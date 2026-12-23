// src/components/GreetingForm.jsx
import { useState } from 'react';
import { supabase } from '../supabaseClient';
import { Send, Music } from 'lucide-react';

export function GreetingForm({ username }) {
  const [song, setSong] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [success, setSuccess] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!message.trim()) return;

    setSending(true);
    setErrorMsg('');

    // Форматираме текста, за да съдържа и песента
    const fullMessage = song.trim() ? `🎵 [Песен: ${song.trim()}] ${message.trim()}` : message.trim();

    const { error } = await supabase.from('greetings').insert([
      {
        sender_name: username || 'Анонимен', // Точно както е в базата
        message: fullMessage,              // Точно както е в базата
        status: 'pending'                  // Точно както е в базата
      }
    ]);

    setSending(false);

    if (error) {
      console.error('Грешка при изпращане:', error);
      setErrorMsg(error.message || 'Неуспешно изпращане');
    } else {
      setSuccess(true);
      setSong('');
      setMessage('');
      setTimeout(() => setSuccess(false), 4000);
    }
  };

  return (
    <div className="bg-slate-900 border border-slate-800 p-6 rounded-2xl shadow-xl">
      <h3 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
        <Music className="text-pink-500" size={20} /> Изпрати Поздрав до DJ-я
      </h3>

      {success && (
        <div className="mb-4 p-3 bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm rounded-xl">
          Поздравът е изпратен успешно!
        </div>
      )}

      {errorMsg && (
        <div className="mb-4 p-3 bg-red-500/10 border border-red-500/20 text-red-400 text-sm rounded-xl">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-xs text-slate-400 uppercase font-semibold mb-1">Желана песен (по желание)</label>
          <input
            type="text"
            placeholder="Име на песен / Изпълнител"
            value={song}
            onChange={(e) => setSong(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-pink-500 text-sm"
          />
        </div>

        <div>
          <label className="block text-xs text-slate-400 uppercase font-semibold mb-1">Съобщение / Текст на поздрава</label>
          <textarea
            required
            rows={3}
            placeholder="Напиши своя поздрав тук..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-pink-500 text-sm resize-none"
          />
        </div>

        <button
          type="submit"
          disabled={sending}
          className="w-full bg-gradient-to-r from-pink-600 to-indigo-600 hover:from-pink-500 hover:to-indigo-500 disabled:opacity-50 text-white font-medium py-2.5 rounded-xl shadow-lg transition-all flex items-center justify-center gap-2"
        >
          <Send size={18} />
          {sending ? 'Изпращане...' : 'Изпрати Поздрав'}
        </button>
      </form>
    </div>
  );
}