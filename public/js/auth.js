import { apiFetch } from './api.js';

export async function checkSession() {
  return apiFetch('/api/auth', { method: 'GET' });
}

export async function loginWithCredentials(username, password) {
  return apiFetch('/api/auth', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export async function logoutSession() {
  return apiFetch('/api/auth', { method: 'DELETE' });
}

export function initGoogleSignIn(clientId, onSuccess, onError) {
  const container = document.getElementById('google-signin-container');
  if (!clientId) {
    if (onError) {
      onError('GOOGLE_CLIENT_ID belum dikonfigurasi pada environment variables Vercel.');
    }
    return;
  }

  const tryRender = () => {
    if (window.google && window.google.accounts && window.google.accounts.id) {
      window.google.accounts.id.initialize({
        client_id: clientId,
        callback: async (response) => {
          try {
            const res = await apiFetch('/api/auth', {
              method: 'POST',
              body: JSON.stringify({ credential: response.credential }),
            });
            onSuccess(res.user);
          } catch (err) {
            if (onError) onError(err.message);
          }
        },
      });
      container.innerHTML = '';
      window.google.accounts.id.renderButton(container, {
        theme: 'outline',
        size: 'large',
        text: 'signin_with',
        shape: 'rectangular',
        locale: 'id',
      });
    } else {
      setTimeout(tryRender, 250);
    }
  };
  tryRender();
}
