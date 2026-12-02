(() => {
  const cookieName = 'gestacolhe_theme';
  const system = matchMedia('(prefers-color-scheme: dark)');
  const cookie = document.cookie.split(';').map(value => value.trim()).find(value => value.startsWith(cookieName + '='));
  const stored = cookie?.slice(cookieName.length + 1);
  let preference = stored === 'light' || stored === 'dark' ? stored : 'system';
  let button;
  let iconPath;
  const dark = () => preference === 'dark' || (preference === 'system' && system.matches);

  function apply() {
    const active = dark();
    document.documentElement.dataset.theme = active ? 'dark' : 'light';
    if (button) {
      button.setAttribute('aria-pressed', String(active));
      button.title = active ? 'Ativar tema claro' : 'Ativar tema escuro';
      iconPath.setAttribute('d', active
        ? 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42'
        : 'M20.9 13.35A9 9 0 1 1 10.65 3.1a7 7 0 0 0 10.25 10.25Z');
    }
  }

  apply();
  system.addEventListener('change', apply);

  document.addEventListener('DOMContentLoaded', () => {
    const resetLogin = document.getElementById('reset-login');
    if (resetLogin) {
      resetLogin.textContent = 'Trocar conta';
      resetLogin.title = 'Trocar conta';
      resetLogin.setAttribute('aria-label', 'Trocar conta');
    }

    const panel = document.querySelector('.login-pf-page .card-pf');
    if (!panel) return;

    const control = document.createElement('div');
    control.className = 'theme-control';
    button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', 'Modo escuro');
    const svgNamespace = 'http://www.w3.org/2000/svg';
    const icon = document.createElementNS(svgNamespace, 'svg');
    Object.entries({
      'aria-hidden': 'true', width: '20', height: '20', viewBox: '0 0 24 24',
      fill: 'none', stroke: 'currentColor', 'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round'
    }).forEach(([key, value]) => icon.setAttribute(key, value));
    iconPath = document.createElementNS(svgNamespace, 'path');
    icon.append(iconPath);
    button.append(icon);
    button.addEventListener('click', () => {
      preference = dark() ? 'light' : 'dark';
      const secure = location.protocol === 'https:' ? '; Secure' : '';
      document.cookie = `${cookieName}=${preference}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
      apply();
    });
    control.append(button);
    panel.prepend(control);
    apply();
  });
})();
