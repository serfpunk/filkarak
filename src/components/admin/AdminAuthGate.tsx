import { useState } from 'react';
import { api } from '../../lib/api';
export function AdminAuthGate({ requiresSetup, onAuthenticated }: { requiresSetup: boolean; onAuthenticated: (token: string) => void }) {
  const [password, setPassword] = useState(''); const [error, setError] = useState(''); const [loading, setLoading] = useState(false);
  const submit = async (e: React.FormEvent) => { e.preventDefault(); setError(''); setLoading(true); try { const r = await api.loginAdmin(password); onAuthenticated(r.token); } catch (err) { setError(err instanceof Error ? err.message : 'Ошибка входа'); } finally { setLoading(false); } };
  return <div className="max-w-md mx-auto py-12"><div className="rounded-2xl border bg-white p-6 space-y-4"><h1 className="font-bold text-xl">Вход в админку</h1>
    {requiresSetup ? <p className="text-sm">Пароль не задан или короче 16 символов. Владелец должен установить ADMIN_PASSWORD в настройках сервера и перезапустить приложение. Через сайт задать пароль нельзя.</p> : <form onSubmit={submit} className="space-y-4"><label className="block">Пароль администратора<input type="password" required value={password} onChange={e => setPassword(e.target.value)} className="block border rounded-xl w-full p-3" /></label><button disabled={loading} className="rounded-xl bg-zinc-900 text-white px-5 py-3">Войти</button></form>}{error && <p className="text-red-700">{error}</p>}
  </div></div>;
}
