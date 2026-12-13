let settings = {};
let historyEnabled = false;
let pendingApi = null;
let pendingHomewizard = null;

function isEnabled(value) { return value === true || value === 'true' || value === 1 || value === '1'; }

function indicator(el, on) {
  el.classList.toggle('on', on);
  el.classList.toggle('off', !on);
}

async function loadSettings() {
  try {
    const response = await fetch('/api/settings', { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load settings');
    settings = await response.json();
  } catch (error) {
    console.warn(error);
  }

  try {
    const response = await fetch('/api/dashboard', { cache: 'no-store' });
    const data = await response.json();
    historyEnabled = !!(data.history && data.history.enabled);
  } catch (error) {
    // The dashboard module reports the connection error separately.
  }

  updateIndicators();
  updateHistoryLabel();
}

function updateIndicators() {
  const apiOn = isEnabled(settings.api_enabled);
  const mqttOn = isEnabled(settings.mqtt_enabled);
  const homewizardOn = isEnabled(settings.homewizard_enabled);
  indicator($('api-indicator'), apiOn);
  indicator($('mqtt-indicator'), mqttOn);
  indicator($('homewizard-indicator'), homewizardOn);
  $('api-label').textContent = apiOn ? 'Disable ESPHome API' : 'Enable ESPHome API';
  $('mqtt-label').textContent = mqttOn ? 'Disable MQTT' : 'Enable MQTT';
  $('homewizard-label').textContent = homewizardOn ? 'Disable HomeWizzard' : 'Enable HomeWizzard';
}

function updateHistoryLabel() {
  $('history-label').textContent = historyEnabled ? 'Disable History' : 'Enable History';
}

async function postSettings(extra) {
  const body = new URLSearchParams({
    wifi_ssid: settings.wifi_ssid || '',
    wifi_password: settings.wifi_password || '',
    mqtt_broker: settings.mqtt_broker || '',
    mqtt_port: String(settings.mqtt_port || 1883),
    mqtt_username: settings.mqtt_username || '',
    mqtt_password: settings.mqtt_password || '',
    ip_mode: settings.ip_mode || 'dhcp',
    static_ip: settings.static_ip || '0.0.0.0',
    gateway: settings.gateway || '0.0.0.0',
    subnet: settings.subnet || '255.255.255.0',
    dns: settings.dns || '0.0.0.0',
    mqtt_enabled: isEnabled(settings.mqtt_enabled) ? 'on' : 'off',
    homewizard_enabled: isEnabled(settings.homewizard_enabled) ? 'on' : 'off',
    api_enabled: isEnabled(settings.api_enabled) ? 'on' : 'off',
    ...extra
  });
  const response = await fetch('/api/settings', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body
  });
  if (!response.ok) throw new Error(await response.text());
  await loadSettings();
}

function openModal(id) {
  $(id).classList.add('open');
}

function closeModal(id) {
  $(id).classList.remove('open');
}

document.querySelectorAll('.modal').forEach(modal => {
  modal.addEventListener('click', event => {
    if (event.target === modal) closeModal(modal.id);
  });
});

// Sign out.
$('logout').addEventListener('click', async () => {
  const button = $('logout');
  button.disabled = true;
  try {
    const response = await fetch('/api/logout', { method: 'POST' });
    if (!response.ok) throw new Error('Could not sign out.');
    window.close();
    if (!window.closed) {
      document.body.innerHTML = '<main style="margin:48px auto;padding:24px;max-width:520px;font-family:system-ui,sans-serif;color:#14231d"><h1>Signed out</h1><p>Your setup session has ended. You can close this tab.</p></main>';
    }
  } catch (error) {
    button.disabled = false;
    window.alert(error.message);
  }
});

// Mobile menu and communication submenu.
const hamburger = $('hamburger-btn');
const dropdown = $('mobile-dropdown');
if (hamburger && dropdown) {
  hamburger.addEventListener('click', () => {
    dropdown.hidden = !dropdown.hidden;
    hamburger.setAttribute('aria-expanded', dropdown.hidden ? 'false' : 'true');
  });
  document.addEventListener('click', event => {
    if (!hamburger.contains(event.target) && !dropdown.contains(event.target)) {
      dropdown.hidden = true;
      hamburger.setAttribute('aria-expanded', 'false');
    }
  });
}

const commToggle = $('menu-communication');
const submenu = $('submenu-communication');
commToggle.addEventListener('click', event => {
  if (submenu.contains(event.target)) return;
  const expanded = commToggle.getAttribute('aria-expanded') === 'true';
  commToggle.setAttribute('aria-expanded', String(!expanded));
  submenu.hidden = expanded;
});

// Load menu pages into the generic modal.
document.querySelectorAll('.menu-item[data-modal]').forEach(item => {
  item.addEventListener('click', async event => {
    event.preventDefault();
    const url = item.getAttribute('data-modal');
    const title = item.getAttribute('data-modal-title') ?? '';
    const subtitle = item.getAttribute('data-modal-subtitle') ?? '';
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      showGenericModal(await response.text(), title, subtitle);
    } catch (error) {
      console.error('Failed to load menu page:', error);
    }
  });
});

function showGenericModal(content, title, subtitle) {
  $('modal-title').innerHTML = title;
  $('modal-subtitle').innerHTML = subtitle;
  $('generic-modal').classList.add('open');
  const documentFragment = new DOMParser().parseFromString(content, 'text/html');
  $('modal-content').innerHTML = documentFragment.body.innerHTML;
  documentFragment.querySelectorAll('style').forEach(style => {
    const clone = document.createElement('style');
    clone.textContent = style.textContent;
    $('modal-content').appendChild(clone);
  });
  executeScripts($('modal-content'));
}

$('modal-close').addEventListener('click', () => closeModal('generic-modal'));

function executeScripts(container) {
  container.querySelectorAll('script:not([src])').forEach(oldScript => {
    const script = document.createElement('script');
    Array.from(oldScript.attributes).forEach(attribute => {
      if (attribute.name !== 'src') script.setAttribute(attribute.name, attribute.value);
    });
    script.textContent = oldScript.textContent;
    oldScript.parentNode.replaceChild(script, oldScript);
  });
  container.querySelectorAll('script[src]').forEach(oldScript => {
    const script = document.createElement('script');
    Array.from(oldScript.attributes).forEach(attribute => script.setAttribute(attribute.name, attribute.value));
    oldScript.parentNode.replaceChild(script, oldScript);
  });
}

// Communication toggles.
$('menu-api').addEventListener('click', async () => {
  pendingApi = !isEnabled(settings.api_enabled);
  try {
    await postSettings({ api_enabled: pendingApi ? 'on' : 'off' });
  } catch (error) {
    alert('Could not change ESPHome Native API: ' + error.message);
  }
});

$('menu-homewizard').addEventListener('click', async () => {
  pendingHomewizard = !isEnabled(settings.homewizard_enabled);
  try {
    await postSettings({ homewizard_enabled: pendingHomewizard ? 'on' : 'off' });
  } catch (error) {
    alert('Could not change HomeWizzard: ' + error.message);
  }
});

// On-device history.
$('menu-history').addEventListener('click', () => {
  $('history-modal-title').textContent = historyEnabled ? 'Disable On-Device History?' : 'Enable On-Device History?';
  $('history-modal-text').textContent = historyEnabled
    ? 'This increases the device lifespan by stopping history writes. All already saved on-device history data will be deleted permanently. Confirm only if you no longer need the graphs.'
    : 'This writes history to flash every 30 minutes using alternating files. This can reduce the device flash lifespan over time.';
  openModal('history-modal');
});

$('history-cancel').addEventListener('click', () => closeModal('history-modal'));
$('history-confirm').addEventListener('click', async () => {
  try {
    const response = await fetch('/api/history-settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'enabled=' + !historyEnabled
    });
    if (!response.ok) throw new Error(await response.text());
    closeModal('history-modal');
    await loadSettings();
  } catch (error) {
    alert('Could not change history setting: ' + error.message);
  }
});

loadSettings();
