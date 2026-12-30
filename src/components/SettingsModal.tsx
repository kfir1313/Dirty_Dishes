import React, { useState } from 'react';
import { KeyRound, X } from 'lucide-react';

interface SettingsModalProps {
  geminiKey: string;
  onSaveKey: (key: string) => void;
  onClose: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({ geminiKey, onSaveKey, onClose }) => {
  const [val, setVal] = useState(geminiKey);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveKey(val.trim());
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs">
      <div className="w-full max-w-md rounded-2xl border border-[#E8E0D5] bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-[#C85A32]" />
            <h3 className="font-serif text-xl font-semibold text-[#1E1915]">AI Extraction Settings</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#6B5E53] hover:bg-[#FAF7F2]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <p className="mb-4 text-sm text-[#6B5E53]">
          URLs, pasted text, and printed recipe photos work out of the box. Optionally add a{' '}
          <strong className="text-[#1E1915]">Gemini API key</strong> for handwritten recipe cards, messy screenshots,
          or websites without structured recipe data.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="mb-1.5 block text-xs font-semibold tracking-wide text-[#6B5E53] uppercase">
              Gemini API Key (stored locally in browser)
            </label>
            <input
              type="password"
              value={val}
              onChange={(e) => setVal(e.target.value)}
              placeholder="AIza..."
              className="w-full rounded-xl border border-[#E8E0D5] bg-[#FAF7F2]/60 px-3.5 py-2.5 text-sm text-[#1E1915] focus:border-[#C85A32] focus:bg-white focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2">
            {geminiKey && (
              <button
                type="button"
                onClick={() => {
                  onSaveKey('');
                  onClose();
                }}
                className="mr-auto text-xs font-medium text-red-600 hover:underline"
              >
                Clear key
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-sm font-medium text-[#6B5E53] hover:bg-[#FAF7F2]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-[#C85A32] px-4 py-2 text-sm font-semibold text-white hover:bg-[#B24D28]"
            >
              Save
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
