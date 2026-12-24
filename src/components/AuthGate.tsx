import { Lock } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { apiRequest, setSessionToken } from '../lib/api';

interface AuthGateProps {
  configured: boolean;
  envManaged: boolean;
  onAuthenticated: () => void;
}

export function AuthGate({ configured, envManaged, onAuthenticated }: AuthGateProps) {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const isSetup = !configured && !envManaged;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    if (isSetup) {
      if (password.length < 6) {
        setError('Пароль должен содержать минимум 6 символов');
        return;
      }
      if (password !== confirmPassword) {
        setError('Пароли не совпадают');
        return;
      }
    } else if (!password) {
      setError('Введите пароль');
      return;
    }

    setSubmitting(true);
    try {
      const endpoint = isSetup ? '/api/auth/setup' : '/api/auth/login';
      const resp = await apiRequest<{ token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      setSessionToken(resp.token);
      onAuthenticated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка входа');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white border border-slate-200 rounded-lg p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-9 h-9 rounded-md bg-blue-700 text-white flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900">SimpleTDS</h1>
            <p className="text-xs text-slate-500">Система распределения трафика</p>
          </div>
        </div>

        <h2 className="text-base font-semibold text-slate-900 mb-2">
          {isSetup ? 'Первичная настройка доступа' : 'Вход в панель управления'}
        </h2>
        <p className="text-sm text-slate-600 mb-6 leading-relaxed">
          {isSetup
            ? 'Задайте пароль администратора. Он сохраняется в виде криптографического хеша на сервере.'
            : envManaged
              ? 'Введите пароль, заданный в переменной окружения TDS_ADMIN_PASSWORD.'
              : 'Введите пароль администратора для доступа к схемам, фильтрам и статистике.'}
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="tds-password" className="block text-sm font-medium text-slate-700 mb-1.5">
              Пароль администратора
            </label>
            <input
              id="tds-password"
              type="password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isSetup ? 'Минимум 6 символов' : 'Введите пароль'}
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
            />
          </div>

          {isSetup && (
            <div>
              <label htmlFor="tds-password-confirm" className="block text-sm font-medium text-slate-700 mb-1.5">
                Повторите пароль
              </label>
              <input
                id="tds-password-confirm"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Повторите пароль"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-md bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-blue-700/20 focus:border-blue-700"
              />
            </div>
          )}

          {error && (
            <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md px-3 py-2" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 hover:bg-blue-800 disabled:opacity-60 rounded-md transition-colors cursor-pointer"
          >
            {submitting ? 'Проверка...' : isSetup ? 'Сохранить пароль и войти' : 'Войти'}
          </button>
        </form>

        <p className="mt-6 text-xs text-slate-500 leading-relaxed">
          Публичные ссылки распределения <span className="font-mono text-slate-700">/to/:id</span> и{' '}
          <span className="font-mono text-slate-700">/go?sid=:id</span> работают без авторизации.
        </p>
      </div>
    </div>
  );
}
