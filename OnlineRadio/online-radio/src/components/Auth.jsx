// src/components/Auth.jsx
import { useState } from 'react';
import { supabase } from '../supabaseClient';
import { Radio, LogIn, UserPlus } from 'lucide-react';

export function Auth() {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleAuth = async (e) => {
    e.preventDefault();
    setError(null);
    setLoading(true);

    if (isSignUp) {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { data: { username } }
      });
      if (error) setError(error.message);
      else alert('Регистрацията е успешна! Приятно прекарване!');
    } else {
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) setError(error.message);
    }
    setLoading(false);
  };

  return (
    <div className="max-w-md w-full mx-auto bg-slate-900 border border-slate-800 p-8 rounded-2xl shadow-xl">
      <div className="flex flex-col items-center mb-6">
        <div className="p-3 bg-indigo-600/10 text-indigo-400 rounded-full mb-2">
          <Radio size={32} />
        </div>
        <h2 className="text-2xl font-bold text-white">
          {isSignUp ? 'Нова Регистрация' : 'Вход в Радиото'}
        </h2>
        <p className="text-sm text-slate-400">Присъедини се към слушателите на живо</p>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 text-red-400 text-sm rounded-lg text-center">
          {error}
        </div>
      )}

      <form onSubmit={handleAuth} className="space-y-4">
        {isSignUp && (
          <div>
            <label className="block text-xs text-slate-400 uppercase font-semibold mb-1">Потребителско име</label>
            <input
              type="text"
              placeholder="DJ_Fan_99"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>
        )}

        <div>
          <label className="block text-xs text-slate-400 uppercase font-semibold mb-1">Имейл</label>
          <input
            type="email"
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-400 uppercase font-semibold mb-1">Парола</label>
          <input
            type="password"
            placeholder="••••••••"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-indigo-600 hover:bg-indigo-500 text-white font-medium py-3 rounded-xl shadow-lg shadow-indigo-600/30 transition-all flex items-center justify-center gap-2"
        >
          {isSignUp ? <UserPlus size={18} /> : <LogIn size={18} />}
          {loading ? 'Зареждане...' : isSignUp ? 'Регистрирай се' : 'Влез'}
        </button>
      </form>

      <div className="mt-6 text-center">
        <button
          onClick={() => setIsSignUp(!isSignUp)}
          className="text-sm text-slate-400 hover:text-indigo-400 transition-colors"
        >
          {isSignUp ? 'Вече имаш профил? Влез оттук' : 'Нямаш профил? Създай си нов'}
        </button>
      </div>
    </div>
  );
}