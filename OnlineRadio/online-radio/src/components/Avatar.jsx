import { useState } from 'react';
import { supabase } from '../supabaseClient';
import { User, Upload } from 'lucide-react';

export function Avatar({ url, onUpload, userId }) {
  const [uploading, setUploading] = useState(false);

  const uploadAvatar = async (event) => {
    try {
      setUploading(true);

      if (!event.target.files || event.target.files.length === 0) {
        throw new Error('Моля, изберете изображение.');
      }

      const file = event.target.files[0];
      const fileExt = file.name.split('.').pop();
      const filePath = `${userId}/${Math.random()}.${fileExt}`;

      // Качване на файла във физическото хранилище
      const { error: uploadError } = await supabase.storage
        .from('avatars')
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      // Вземане на публичния URL адрес
      const { data } = supabase.storage.from('avatars').getPublicUrl(filePath);
      
      onUpload(data.publicUrl);
    } catch (error) {
      alert(error.message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative group">
        {url ? (
          <img
            src={url}
            alt="Аватар"
            className="w-20 h-20 rounded-full object-cover border-2 border-indigo-500 shadow-lg shadow-indigo-500/20"
          />
        ) : (
          <div className="w-20 h-20 rounded-full bg-slate-800 border-2 border-slate-700 flex items-center justify-center text-slate-400">
            <User size={36} />
          </div>
        )}

        <label className="absolute bottom-0 right-0 bg-indigo-600 hover:bg-indigo-500 text-white p-1.5 rounded-full cursor-pointer shadow-md transition-all">
          <Upload size={14} />
          <input
            type="file"
            accept="image/*"
            onChange={uploadAvatar}
            disabled={uploading}
            className="hidden"
          />
        </label>
      </div>
      {uploading && <span className="text-xs text-indigo-400 animate-pulse">Качване...</span>}
    </div>
  );
}