const diagram = document.querySelector('.diagram');
const providers = {
  google: ['Google Cloud', 'Deploy to a Compute Engine VM and connect through an IAP tunnel.', 'google-cloud'],
  render: ['Render', 'Open a Blueprint that provisions the web service and PostgreSQL.', 'render'],
  aws: ['AWS', 'Provision an EC2 instance with CloudFormation and connect through Session Manager.', 'aws'],
  railway: ['Railway', 'Sign in through Railway and deploy Flagsmith with PostgreSQL in one project.', 'railway']
};
const buttons = diagram.querySelectorAll('.provider');
const title = document.querySelector('#provider-title');
const summary = document.querySelector('#provider-summary');
const link = document.querySelector('#provider-link');

function showProvider(key) {
  const [name, description, anchor] = providers[key];
  diagram.dataset.active = key;
  title.textContent = name;
  summary.textContent = description;
  link.href = 'https://github.com/axnima/flagterm#deploy-on-' + anchor;
  link.setAttribute('aria-label', name + ' setup');
  for (const button of buttons) {
    button.setAttribute('aria-pressed', String(button.dataset.provider === key));
  }
}

for (const button of buttons) {
  const select = () => showProvider(button.dataset.provider);
  button.addEventListener('pointerenter', event => {
    if (event.pointerType === 'mouse') select();
  });
  button.addEventListener('focus', select);
  button.addEventListener('click', select);
}

const copy = document.querySelector('#copy-command');
const command = document.querySelector('#install-command');
const copyStatus = document.querySelector('#copy-status');
if (navigator.clipboard) {
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(command.textContent);
      copyStatus.textContent = 'Command copied.';
    } catch {
      copyStatus.textContent = 'Select and copy the command above.';
    }
  });
}
