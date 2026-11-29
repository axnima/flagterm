import { execFile, spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { promisify } from 'node:util';
import { chooseOption } from './menu.ts';
import { vmStartupScript } from './vm.ts';

const runFile = promisify(execFile);
const stackName = 'flagterm';
const port = 18000;
const origin = 'http://localhost:' + port;
const installCli = 'https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html';
const installPlugin = 'https://docs.aws.amazon.com/systems-manager/latest/userguide/session-manager-working-with-install-plugin.html';
type Run = (args: string[]) => Promise<string>;
type Stack = { StackStatus: string; Tags?: { Key: string; Value: string }[]; Outputs?: { OutputKey: string; OutputValue: string }[] };

export function awsStack(vpcId: string, subnetId: string, compose: string) {
  return {
    AWSTemplateFormatVersion: '2010-09-09',
    Description: 'Flagsmith and PostgreSQL with Session Manager access',
    Parameters: {
      UbuntuAmi: {
        Type: 'AWS::SSM::Parameter::Value<AWS::EC2::Image::Id>',
        Default: '/aws/service/canonical/ubuntu/server/noble/stable/current/amd64/hvm/ebs-gp3/ami-id'
      }
    },
    Resources: {
      SessionRole: {
        Type: 'AWS::IAM::Role',
        Properties: {
          AssumeRolePolicyDocument: {
            Version: '2012-10-17',
            Statement: [{ Effect: 'Allow', Principal: { Service: 'ec2.amazonaws.com' }, Action: 'sts:AssumeRole' }]
          },
          ManagedPolicyArns: [{ 'Fn::Sub': 'arn:${AWS::Partition}:iam::aws:policy/AmazonSSMManagedInstanceCore' }]
        }
      },
      InstanceProfile: { Type: 'AWS::IAM::InstanceProfile', Properties: { Roles: [{ Ref: 'SessionRole' }] } },
      SecurityGroup: {
        Type: 'AWS::EC2::SecurityGroup',
        Properties: { GroupDescription: 'Outbound access for Flagterm and Systems Manager', VpcId: vpcId }
      },
      LaunchTemplate: {
        Type: 'AWS::EC2::LaunchTemplate',
        Properties: {
          LaunchTemplateData: {
            MetadataOptions: { HttpTokens: 'required', HttpPutResponseHopLimit: 1 },
            CreditSpecification: { CpuCredits: 'standard' }
          }
        }
      },
      Instance: {
        Type: 'AWS::EC2::Instance',
        Properties: {
          ImageId: { Ref: 'UbuntuAmi' },
          InstanceType: 't3.medium',
          IamInstanceProfile: { Ref: 'InstanceProfile' },
          LaunchTemplate: {
            LaunchTemplateId: { Ref: 'LaunchTemplate' },
            Version: { 'Fn::GetAtt': ['LaunchTemplate', 'LatestVersionNumber'] }
          },
          NetworkInterfaces: [{ DeviceIndex: '0', SubnetId: subnetId, GroupSet: [{ Ref: 'SecurityGroup' }], AssociatePublicIpAddress: true }],
          BlockDeviceMappings: [{ DeviceName: '/dev/sda1', Ebs: { VolumeType: 'gp3', VolumeSize: 20, Encrypted: true, DeleteOnTermination: true } }],
          UserData: { 'Fn::Base64': vmStartupScript(compose, origin) },
          Tags: [{ Key: 'Name', Value: stackName }]
        }
      }
    },
    Outputs: { InstanceId: { Value: { Ref: 'Instance' } } }
  };
}

export async function findAwsStack(run: Run) {
  let stack: Stack;
  try {
    stack = JSON.parse(await run(['cloudformation', 'describe-stacks', '--stack-name', stackName, '--query', 'Stacks[0]', '--output', 'json']));
  } catch (error) {
    if (/ValidationError.*Stack with id flagterm does not exist/.test(String(error))) return;
    throw error;
  }
  if (!stack.Tags?.some(tag => tag.Key === 'ManagedBy' && tag.Value === 'Flagterm')) {
    throw new Error('A CloudFormation stack named flagterm already exists outside Flagterm. Choose another region.');
  }
  return stack;
}

async function createStack(run: Run) {
  const subnets = JSON.parse(await run(['ec2', 'describe-subnets', '--filters',
    'Name=default-for-az,Values=true', 'Name=state,Values=available', '--query',
    'sort_by(Subnets,&AvailabilityZone)[].{vpcId:VpcId,subnetId:SubnetId}', '--output', 'json']));
  if (!subnets.length) throw new Error('No default subnet is available in this region. Choose a region with an AWS default VPC.');
  const { vpcId, subnetId } = subnets[0];
  const compose = readFileSync(new URL('../compose.yaml', import.meta.url), 'utf8');
  await run(['cloudformation', 'create-stack', '--stack-name', stackName, '--capabilities', 'CAPABILITY_IAM',
    '--tags', 'Key=ManagedBy,Value=Flagterm', '--template-body', JSON.stringify(awsStack(vpcId, subnetId, compose))]);
}

async function connectAws(run: Run, cliArgs: string[], instance: string) {
  console.log('Waiting for AWS Systems Manager to connect to ' + instance + '…');
  const deadline = Date.now() + 8 * 60_000;
  for (;;) {
    if (Date.now() >= deadline) {
      throw new Error('The instance did not connect to Systems Manager. Check its EC2 system log and outbound internet access.');
    }
    if (await run(['ssm', 'get-connection-status', '--target', instance, '--query', 'Status', '--output', 'text']) === 'connected') break;
    await sleep(5000);
  }

  const tunnel = spawn('aws', [...cliArgs, 'ssm', 'start-session', '--target', instance,
    '--document-name', 'AWS-StartPortForwardingSession',
    '--parameters', JSON.stringify({ portNumber: ['8000'], localPortNumber: [String(port)] })],
  { detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  let details = '';
  let listening = false;
  let failure: Error | undefined;
  const capture = (chunk: Buffer) => {
    details = (details + chunk).slice(-2000);
    listening ||= details.includes('Port ' + port + ' opened for sessionId');
  };
  tunnel.stdout.on('data', capture);
  tunnel.stderr.on('data', capture);
  tunnel.once('error', error => { failure = error; });
  tunnel.once('close', () => { failure ??= new Error('AWS Session Manager tunnel ended. ' + details.trim()); });
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    process.off('exit', close);
    process.off('SIGINT', onSignal);
    process.off('SIGTERM', onSignal);
    if (!tunnel.pid) return;
    try {
      // The AWS CLI starts Session Manager as a separate process in this group.
      process.kill(-tunnel.pid, 'SIGTERM');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ESRCH') throw error;
    }
  }
  function onSignal(signal: NodeJS.Signals) {
    close();
    if (!process.listenerCount(signal)) process.kill(process.pid, signal);
  }
  process.once('exit', close);
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  console.log('Waiting for Flagsmith through Session Manager…');
  try {
    const readyBy = Date.now() + 8 * 60_000;
    while (Date.now() < readyBy) {
      if (failure) throw failure;
      if (listening) {
        const health = await fetch(origin + '/health/liveness/', {
          signal: AbortSignal.timeout(3000), redirect: 'error'
        }).catch(() => undefined);
        await health?.body?.cancel();
        if (health?.ok && !failure) return { origin, close };
      }
      await sleep(2500);
    }
    throw new Error('Flagsmith did not become healthy. Check the EC2 system log for startup or Docker errors.');
  } catch (error) {
    close();
    throw error;
  }
}

export async function deployAws() {
  const action = await chooseOption('AWS', ['Deploy or resume', 'Stop the instance', 'Cancel']);
  if (action === 'Cancel') return;
  if (!['linux', 'darwin'].includes(process.platform)) {
    throw new Error('The AWS wizard supports Linux and macOS.');
  }
  const version = await runFile('aws', ['--version']).catch(() => undefined);
  if (!version?.stdout.startsWith('aws-cli/2.')) throw new Error('Install AWS CLI v2 and configure a profile. ' + installCli);
  if (action === 'Deploy or resume') {
    await runFile('session-manager-plugin', ['--version']).catch(() => {
      throw new Error('Install the AWS Session Manager plugin. ' + installPlugin);
    });
  }
  const region = await chooseOption('AWS region', ['us-east-1', 'ap-south-1', 'eu-west-1']);
  const cliArgs = ['--region', region, '--no-cli-pager', '--no-cli-auto-prompt'];
  const run: Run = async args => (await runFile('aws', [...cliArgs, ...args], { encoding: 'utf8' })).stdout.trim();
  const account = await run(['sts', 'get-caller-identity', '--query', 'Account', '--output', 'text']);
  console.log('AWS account ' + account + ' · ' + region);
  let stack = await findAwsStack(run);
  if (!stack && action === 'Stop the instance') {
    console.log('No Flagterm CloudFormation stack exists in this account and region.');
    return;
  }

  if (action === 'Deploy or resume') {
    const choice = await chooseOption('Deploy or resume a t3.medium with a 20 GB disk and outbound public IPv4? AWS charges may apply.',
      ['Cancel', 'Continue']);
    if (choice === 'Cancel') return;
    if (!stack || stack.StackStatus === 'CREATE_IN_PROGRESS') {
      if (!stack) await createStack(run);
      console.log('Waiting for the Flagterm CloudFormation stack…');
      await run(['cloudformation', 'wait', 'stack-create-complete', '--stack-name', stackName]).catch(() => {
        throw new Error('CloudFormation did not finish creating flagterm. Check its Events tab in ' + region + '.');
      });
      stack = await findAwsStack(run);
    }
  }

  const instance = stack?.Outputs?.find(item => item.OutputKey === 'InstanceId')?.OutputValue;
  if (!stack || !instance || !['CREATE_COMPLETE', 'UPDATE_COMPLETE', 'UPDATE_ROLLBACK_COMPLETE'].includes(stack.StackStatus)) {
    throw new Error('The Flagterm stack is ' + (stack?.StackStatus ?? 'unavailable') + '. Check CloudFormation Events in ' + region + '.');
  }
  const ec2 = ['--instance-ids', instance];
  const state = await run(['ec2', 'describe-instances', ...ec2, '--query', 'Reservations[0].Instances[0].State.Name', '--output', 'text']);
  if (action === 'Stop the instance') {
    if (state === 'stopped' || state === 'stopping') {
      console.log('The instance is already ' + state + '.');
      return;
    }
    if (state !== 'running') throw new Error('The instance is ' + state + '. Wait until it is running before stopping it.');
    if (await chooseOption('Stop ' + instance + '? The disk and Flagsmith data stay in place and disk charges can continue.',
      ['Cancel', 'Stop instance']) === 'Stop instance') {
      await run(['ec2', 'stop-instances', ...ec2]);
      console.log('AWS is stopping ' + instance + '.');
    }
    return;
  }

  if (state === 'stopped') {
    await run(['ec2', 'start-instances', ...ec2]);
  } else if (state !== 'running' && state !== 'pending') {
    throw new Error('The instance is ' + state + '. Wait until it finishes changing state and retry.');
  }
  return connectAws(run, cliArgs, instance);
}
