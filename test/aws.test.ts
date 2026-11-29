import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { awsStack, findAwsStack } from '../src/aws.ts';

test('deploys Flagsmith on an encrypted boot disk with no inbound security group rules', () => {
  const compose = readFileSync(new URL('../compose.yaml', import.meta.url), 'utf8');
  const { Resources } = awsStack('vpc-123', 'subnet-123', compose);
  assert.deepEqual(Resources.SecurityGroup.Properties, {
    GroupDescription: 'Outbound access for Flagterm and Systems Manager',
    VpcId: 'vpc-123'
  });
  const { NetworkInterfaces, BlockDeviceMappings, UserData } = Resources.Instance.Properties;
  assert.deepEqual(NetworkInterfaces[0].GroupSet, [{ Ref: 'SecurityGroup' }]);
  assert.equal(NetworkInterfaces[0].SubnetId, 'subnet-123');
  assert.equal(BlockDeviceMappings[0].Ebs.Encrypted, true);
  assert.equal(Resources.LaunchTemplate.Properties.LaunchTemplateData.MetadataOptions.HttpTokens, 'required');
  const startup = UserData['Fn::Base64'];
  assert.match(startup, /"127\.0\.0\.1:8000:8000"/);
  assert.match(startup, /API_URL: http:\/\/localhost:18000\/api\/v1\//);
  assert.match(startup, /pgdata:\/var\/lib\/postgresql\/data/);
});

test('only reuses a CloudFormation stack tagged by Flagterm', async () => {
  const stack = { StackStatus: 'CREATE_COMPLETE', Tags: [{ Key: 'ManagedBy', Value: 'Flagterm' }] };
  assert.deepEqual(await findAwsStack(async () => JSON.stringify(stack)), stack);
  assert.equal(await findAwsStack(async () => {
    throw new Error('An error occurred (ValidationError) when calling the DescribeStacks operation: Stack with id flagterm does not exist');
  }), undefined);
  await assert.rejects(findAwsStack(async () => JSON.stringify({ ...stack, Tags: [] })), /outside Flagterm/);
  await assert.rejects(findAwsStack(async () => { throw new Error('AccessDenied'); }), /AccessDenied/);
});
