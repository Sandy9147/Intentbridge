/**
 * app.js - Application Bootstrap + Authentication Gate
 */
import * as API from './api.js';
import * as State from './state.js';
import { toast } from './ui.js';
import * as Sidebar from './sidebar.js';
import * as Chat from './chat.js';
import * as Analytics from './analytics.js';
import * as History from './history.js';
import * as Batch from './batch.js';

let _appInited = false;
let _authMode = 'signin';

function bootAppModules() {
  if (_appInited) return;
  Sidebar.init();
  Chat.init();
  Analytics.init();
  History.init();
  Batch.init();
  document.getElementById('btn-refresh-history')?.addEventListener('click', () => History.render());
  Sidebar._showPage('chat');
  _bindSettingsModal();
  document.getElementById('conv-id-value')?.addEventListener('click', () => {
    const id = State.get('conversationId');
    if (!id) return;
    navigator.clipboard?.writeText(id).then(() => toast('ID copied to clipboard', 'success'));
  });
  _appInited = true;
}

function setAuthenticatedUI(authenticated) {
  const body = document.body;
  const authScreen = document.getElementById('auth-screen');
  const appShell = document.getElementById('app-shell');
  if (!authScreen || !appShell) return;

  if (authenticated) {
    body.classList.add('is-authenticated');
    authScreen.classList.add('auth-exit');
    setTimeout(() => {
      authScreen.classList.add('hidden');
      appShell.classList.remove('hidden');
      appShell.classList.add('app-enter');
    }, 360);
  } else {
    body.classList.remove('is-authenticated');
    authScreen.classList.remove('hidden', 'auth-exit');
    appShell.classList.add('hidden');
    appShell.classList.remove('app-enter');
  }
}

function applyAuthResult(payload) {
  const token = payload?.token || '';
  const user = payload?.user || null;
  if (!token) return;
  State.saveAuthToken(token);
  State.saveAuthUser(user);
  State.set('authToken', token);
  State.set('authUser', user);
  API.setAuthToken(token);

  const nameEl = document.getElementById('auth-user-name');
  const emailEl = document.getElementById('auth-user-email');
  if (nameEl) nameEl.textContent = user?.full_name || 'Authenticated User';
  if (emailEl) emailEl.textContent = user?.email || '';
}

function logout() {
  State.clearConversation();
  State.clearAuthToken();
  State.set('authToken', '');
  State.set('authUser', null);
  API.setAuthToken('');
  setAuthenticatedUI(false);
  _setAuthMode('signin', false);
}

function _setAuthMode(mode, animate = true) {
  const authCard = document.getElementById('auth-card');
  const title = document.getElementById('auth-card-title');
  const subtitle = document.getElementById('auth-card-subtitle');
  const signInForm = document.getElementById('signin-form');
  const signUpForm = document.getElementById('signup-form');
  if (!authCard || !title || !subtitle || !signInForm || !signUpForm) return;

  _authMode = mode;

  const applyMode = () => {
    const isSignIn = mode === 'signin';
    title.textContent = isSignIn ? 'Sign In' : 'Create Account';
    subtitle.textContent = isSignIn ? 'Welcome back. Continue with clarity.' : 'Join ContextGuard and start safer conversations.';
    signInForm.classList.toggle('hidden', !isSignIn);
    signUpForm.classList.toggle('hidden', isSignIn);
    authCard.classList.remove('swap-out');
    authCard.classList.add('swap-in');
    setTimeout(() => authCard.classList.remove('swap-in'), 320);
  };

  if (!animate) {
    applyMode();
    return;
  }

  authCard.classList.remove('swap-in');
  authCard.classList.add('swap-out');
  setTimeout(applyMode, 220);
}

function markFieldError(inputEl, msgEl, message) {
  inputEl?.classList.add('invalid');
  if (msgEl) {
    msgEl.textContent = message;
    msgEl.classList.remove('hidden');
  }
}

function clearFormErrors(form) {
  form.querySelectorAll('.auth-input.invalid').forEach(el => el.classList.remove('invalid'));
  form.querySelectorAll('.field-error').forEach(el => {
    el.textContent = '';
    el.classList.add('hidden');
  });
}

async function handleSignIn(e) {
  e.preventDefault();
  const form = e.currentTarget;
  clearFormErrors(form);

  const email = form.querySelector('#signin-email');
  const password = form.querySelector('#signin-password');
  const formError = form.querySelector('#signin-error');
  const submitBtn = form.querySelector('button[type="submit"]');
  const emailValue = email?.value?.trim() || '';
  const passwordValue = password?.value || '';

  let invalid = false;
  if (!emailValue.includes('@')) {
    markFieldError(email, form.querySelector('[data-error-for="signin-email"]'), 'Enter a valid email.');
    invalid = true;
  }
  if (passwordValue.length < 8) {
    markFieldError(password, form.querySelector('[data-error-for="signin-password"]'), 'Password must be at least 8 characters.');
    invalid = true;
  }
  if (invalid) {
    form.classList.add('shake');
    setTimeout(() => form.classList.remove('shake'), 360);
    return;
  }

  submitBtn.disabled = true;
  submitBtn.classList.add('loading');
  submitBtn.innerHTML = '<span class="spinner"></span> Signing In';
  const { data, error } = await API.login(emailValue, passwordValue);
  submitBtn.disabled = false;
  submitBtn.classList.remove('loading');
  submitBtn.innerHTML = 'Sign In';

  if (error || !data?.token) {
    form.classList.add('shake');
    setTimeout(() => form.classList.remove('shake'), 360);
    if (formError) {
      formError.textContent = error || 'Login failed.';
      formError.classList.remove('hidden');
    }
    return;
  }

  submitBtn.classList.add('success');
  submitBtn.innerHTML = 'Success';
  applyAuthResult(data);
  bootAppModules();
  setAuthenticatedUI(true);
  setTimeout(() => {
    submitBtn.classList.remove('success');
    submitBtn.innerHTML = 'Sign In';
  }, 500);
}

async function handleSignUp(e) {
  e.preventDefault();
  const form = e.currentTarget;
  clearFormErrors(form);

  const fullName = form.querySelector('#signup-name');
  const email = form.querySelector('#signup-email');
  const password = form.querySelector('#signup-password');
  const confirm = form.querySelector('#signup-confirm');
  const formError = form.querySelector('#signup-error');
  const submitBtn = form.querySelector('button[type="submit"]');

  const fullNameValue = fullName?.value?.trim() || '';
  const emailValue = email?.value?.trim() || '';
  const passwordValue = password?.value || '';
  const confirmValue = confirm?.value || '';

  let invalid = false;
  if (fullNameValue.length < 2) {
    markFieldError(fullName, form.querySelector('[data-error-for="signup-name"]'), 'Enter your full name.');
    invalid = true;
  }
  if (!emailValue.includes('@')) {
    markFieldError(email, form.querySelector('[data-error-for="signup-email"]'), 'Enter a valid email.');
    invalid = true;
  }
  if (passwordValue.length < 8) {
    markFieldError(password, form.querySelector('[data-error-for="signup-password"]'), 'Password must be at least 8 characters.');
    invalid = true;
  }
  if (confirmValue !== passwordValue) {
    markFieldError(confirm, form.querySelector('[data-error-for="signup-confirm"]'), 'Passwords do not match.');
    invalid = true;
  }
  if (invalid) {
    form.classList.add('shake');
    setTimeout(() => form.classList.remove('shake'), 360);
    return;
  }

  submitBtn.disabled = true;
  submitBtn.classList.add('loading');
  submitBtn.innerHTML = '<span class="spinner"></span> Creating';
  const { data, error } = await API.register(fullNameValue, emailValue, passwordValue, confirmValue);
  submitBtn.disabled = false;
  submitBtn.classList.remove('loading');
  submitBtn.innerHTML = 'Create Account';

  if (error || !data?.token) {
    form.classList.add('shake');
    setTimeout(() => form.classList.remove('shake'), 360);
    if (formError) {
      formError.textContent = error || 'Registration failed.';
      formError.classList.remove('hidden');
    }
    return;
  }

  submitBtn.classList.add('success');
  submitBtn.innerHTML = 'Success';
  applyAuthResult(data);
  bootAppModules();
  setAuthenticatedUI(true);
  setTimeout(() => {
    submitBtn.classList.remove('success');
    submitBtn.innerHTML = 'Create Account';
  }, 500);
}

function bindAuthUI() {
  document.querySelectorAll('.auth-switch').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-target');
      _setAuthMode(target === 'signup' ? 'signup' : 'signin', true);
    });
  });

  document.getElementById('signin-form')?.addEventListener('submit', handleSignIn);
  document.getElementById('signup-form')?.addEventListener('submit', handleSignUp);
  document.getElementById('btn-logout')?.addEventListener('click', logout);

  document.querySelectorAll('.auth-field input').forEach(input => {
    input.addEventListener('focus', () => input.closest('.auth-field')?.classList.add('focused'));
    input.addEventListener('blur', () => {
      const field = input.closest('.auth-field');
      if (!input.value.trim()) field?.classList.remove('focused');
    });
  });
}

async function boot() {
  // Existing persisted config
  const savedKey = State.loadApiKey();
  if (savedKey) {
    State.set('apiKey', savedKey);
    API.setApiKey(savedKey);
  }
  const savedBackendUrl = State.loadBackendUrl();
  const backendUrl = API.setApiBase(savedBackendUrl || '');
  State.set('backendUrl', backendUrl);

  bindAuthUI();

  const token = State.loadAuthToken();
  const user = State.loadAuthUser();
  if (token) {
    State.set('authToken', token);
    State.set('authUser', user);
    API.setAuthToken(token);
    const { error } = await API.checkHealth();
    if (!error) {
      if (user) applyAuthResult({ token, user });
      bootAppModules();
      setAuthenticatedUI(true);
      return;
    }
    State.clearAuthToken();
    API.setAuthToken('');
  }

  _setAuthMode('signin', false);
  setAuthenticatedUI(false);
}

function _bindSettingsModal() {
  const openBtn = document.getElementById('btn-settings');
  const backdrop = document.getElementById('settings-modal');
  const closeBtn = document.getElementById('settings-close');
  const saveBtn = document.getElementById('settings-save');
  const keyInput = document.getElementById('settings-api-key');
  const urlInput = document.getElementById('settings-backend-url');

  if (!openBtn || !backdrop) return;

  openBtn.addEventListener('click', () => {
    if (keyInput) keyInput.value = State.get('apiKey') || '';
    if (urlInput) urlInput.value = State.get('backendUrl') || API.getApiBase();
    backdrop.classList.add('open');
  });

  closeBtn?.addEventListener('click', () => backdrop.classList.remove('open'));

  backdrop.addEventListener('click', e => {
    if (e.target === backdrop) backdrop.classList.remove('open');
  });

  saveBtn?.addEventListener('click', () => {
    const key = keyInput?.value?.trim() || '';
    const backendUrlInput = urlInput?.value?.trim() || '';
    const backendUrl = API.setApiBase(backendUrlInput);

    State.saveApiKey(key);
    State.saveBackendUrl(backendUrl);
    API.setApiKey(key);
    State.set('backendUrl', backendUrl);
    backdrop.classList.remove('open');
    toast('Settings saved', 'success');
  });

  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') backdrop.classList.remove('open');
  });
}

document.addEventListener('DOMContentLoaded', boot);
