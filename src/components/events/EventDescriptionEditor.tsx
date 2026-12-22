import React, { useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import toast from 'react-hot-toast';
import {
  Bold,
  Italic,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Minus,
  Wand2,
  Eye,
  PenTool,
  Smile,
  Sparkles,
} from 'lucide-react';
import { sanitizeEventDescription } from '../../utils/markdownUtils';

interface EventDescriptionEditorProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
  minCharacters?: number;
  placeholder?: string;
}

const QUICK_EMOJIS = ['🪔', '✨', '💃', '🕺', '🎵', '🍽️', '🥂', '👗', '👶', '❤️', '🌟', '📍'];

export const EventDescriptionEditor: React.FC<EventDescriptionEditorProps> = ({
  value = '',
  onChange,
  disabled = false,
  error,
  minCharacters = 5,
  placeholder = 'Describe your event in detail... Markdown and ChatGPT text supported!',
}) => {
  const [activeTab, setActiveTab] = useState<'write' | 'preview'>('write');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Helper to wrap or insert text at current cursor/selection
  const insertFormatting = (prefix: string, suffix: string = '', defaultText: string = '') => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart || 0;
    const end = textarea.selectionEnd || 0;
    const selectedText = value.slice(start, end) || defaultText;

    const replacement = `${prefix}${selectedText}${suffix}`;
    const newValue = value.slice(0, start) + replacement + value.slice(end);

    onChange(newValue);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(
        start + prefix.length,
        start + prefix.length + selectedText.length
      );
    }, 0);
  };

  // Helper to prefix selected lines (e.g. for bullet lists or headings)
  const prefixLines = (prefix: string) => {
    const textarea = textareaRef.current;
    if (!textarea) return;

    const start = textarea.selectionStart || 0;
    const end = textarea.selectionEnd || 0;

    const selectedText = value.slice(start, end);
    if (!selectedText) {
      insertFormatting(`\n${prefix}`, '', 'List item');
      return;
    }

    const lines = selectedText.split('\n');
    const prefixed = lines.map((line) => `${prefix}${line}`).join('\n');
    const newValue = value.slice(0, start) + prefixed + value.slice(end);

    onChange(newValue);

    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start, start + prefixed.length);
    }, 0);
  };

  // Keyboard shortcut listener
  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (disabled) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      insertFormatting('**', '**', 'bold text');
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      insertFormatting('*', '*', 'italic text');
    }
  };

  // Magic wand: cleans up ChatGPT markdown and spacing
  const handleAutoClean = () => {
    if (!value.trim()) {
      toast('Add some text first to format', { icon: 'ℹ️' });
      return;
    }
    const cleaned = sanitizeEventDescription(value);
    onChange(cleaned);
    toast.success('Cleaned up markdown & spacing!');
  };

  const wordCount = value.trim() ? value.trim().split(/\s+/).length : 0;
  const charCount = value.length;
  const isReady = charCount >= minCharacters;

  return (
    <div className="w-full">
      <div
        className={`rounded-xl border transition-all duration-200 overflow-hidden ${
          error
            ? 'border-red-300 ring-2 ring-red-100 bg-red-50/10'
            : 'border-gray-200 bg-white shadow-xs focus-within:border-[#F25129] focus-within:ring-2 focus-within:ring-orange-500/20'
        }`}
      >
        {/* Editor Top Navigation & Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-slate-50 border-b border-gray-200 select-none">
          {/* Write / Preview Tab switcher */}
          <div className="flex items-center gap-1 p-0.5 bg-gray-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('write')}
              disabled={disabled}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                activeTab === 'write'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PenTool className="w-3.5 h-3.5 text-[#F25129]" />
              Write
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('preview')}
              disabled={disabled}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all ${
                activeTab === 'preview'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="w-3.5 h-3.5 text-[#F25129]" />
              Preview
            </button>
          </div>

          {/* Formatting tools (visible in write tab) */}
          {activeTab === 'write' && (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => insertFormatting('**', '**', 'bold text')}
                disabled={disabled}
                title="Bold (Ctrl+B / Cmd+B)"
                className="p-1.5 text-slate-700 hover:text-slate-900 hover:bg-white rounded-md transition border border-transparent hover:border-gray-200"
              >
                <Bold className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertFormatting('*', '*', 'italic text')}
                disabled={disabled}
                title="Italic (Ctrl+I / Cmd+I)"
                className="p-1.5 text-slate-700 hover:text-slate-900 hover:bg-white rounded-md transition border border-transparent hover:border-gray-200"
              >
                <Italic className="w-4 h-4" />
              </button>
              <span className="w-px h-4 bg-gray-300 mx-0.5" />
              <button
                type="button"
                onClick={() => prefixLines('## ')}
                disabled={disabled}
                title="Heading 2"
                className="p-1.5 text-slate-700 hover:text-slate-900 hover:bg-white rounded-md transition border border-transparent hover:border-gray-200"
              >
                <Heading2 className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => prefixLines('### ')}
                disabled={disabled}
                title="Heading 3"
                className="p-1.5 text-slate-700 hover:text-slate-900 hover:bg-white rounded-md transition border border-transparent hover:border-gray-200"
              >
                <Heading3 className="w-4 h-4" />
              </button>
              <span className="w-px h-4 bg-gray-300 mx-0.5" />
              <button
                type="button"
                onClick={() => prefixLines('- ')}
                disabled={disabled}
                title="Bullet List"
                className="p-1.5 text-slate-700 hover:text-slate-900 hover:bg-white rounded-md transition border border-transparent hover:border-gray-200"
              >
                <List className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => prefixLines('1. ')}
                disabled={disabled}
                title="Numbered List"
                className="p-1.5 text-slate-700 hover:text-slate-900 hover:bg-white rounded-md transition border border-transparent hover:border-gray-200"
              >
                <ListOrdered className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => prefixLines('> ')}
                disabled={disabled}
                title="Quote"
                className="p-1.5 text-slate-700 hover:text-slate-900 hover:bg-white rounded-md transition border border-transparent hover:border-gray-200"
              >
                <Quote className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => insertFormatting('\n\n---\n\n')}
                disabled={disabled}
                title="Horizontal Divider"
                className="p-1.5 text-slate-700 hover:text-slate-900 hover:bg-white rounded-md transition border border-transparent hover:border-gray-200"
              >
                <Minus className="w-4 h-4" />
              </button>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                  disabled={disabled}
                  title="Insert Emoji"
                  className="p-1.5 text-slate-700 hover:text-slate-900 hover:bg-white rounded-md transition border border-transparent hover:border-gray-200"
                >
                  <Smile className="w-4 h-4 text-amber-500" />
                </button>
                {showEmojiPicker && (
                  <div className="absolute right-0 top-full mt-1 p-2 bg-white rounded-xl shadow-lg border border-gray-200 z-30 flex flex-wrap gap-1.5 w-48">
                    {QUICK_EMOJIS.map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => {
                          insertFormatting(em + ' ');
                          setShowEmojiPicker(false);
                        }}
                        className="w-8 h-8 rounded-lg hover:bg-orange-50 text-base flex items-center justify-center transition"
                      >
                        {em}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <span className="w-px h-4 bg-gray-300 mx-0.5" />

              {/* One-click Magic Beautifier */}
              <button
                type="button"
                onClick={handleAutoClean}
                disabled={disabled}
                title="Auto-clean formatting: closes unclosed asterisks, converts bullets, cleans line breaks"
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-orange-700 bg-orange-50 hover:bg-orange-100 rounded-md border border-orange-200/80 transition"
              >
                <Wand2 className="w-3.5 h-3.5 text-[#F25129]" />
                <span className="hidden sm:inline">Clean Format</span>
              </button>
            </div>
          )}
        </div>

        {/* Content Area */}
        {activeTab === 'write' ? (
          <textarea
            ref={textareaRef}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            rows={8}
            placeholder={placeholder}
            className="w-full px-4 py-3.5 text-slate-800 placeholder-gray-400 text-sm md:text-base leading-relaxed resize-y focus:outline-none bg-transparent min-h-[180px]"
          />
        ) : (
          <div className="px-5 py-4 min-h-[180px] max-h-[420px] overflow-y-auto bg-slate-50/50">
            {value.trim() ? (
              <div className="prose prose-slate max-w-none text-slate-700 text-sm md:text-base leading-relaxed break-words">
                <ReactMarkdown
                  remarkPlugins={[remarkGfm]}
                  components={{
                    p: ({ node, ...props }) => (
                      <p className="mb-3.5 last:mb-0 leading-relaxed text-slate-700 whitespace-pre-line" {...props} />
                    ),
                    strong: ({ node, ...props }) => (
                      <strong className="font-bold text-slate-900" {...props} />
                    ),
                    em: ({ node, ...props }) => (
                      <em className="italic text-slate-800" {...props} />
                    ),
                    ul: ({ node, ...props }) => (
                      <ul className="list-disc pl-5 my-3 space-y-1.5 text-slate-700 marker:text-[#F25129]" {...props} />
                    ),
                    ol: ({ node, ...props }) => (
                      <ol className="list-decimal pl-5 my-3 space-y-1.5 text-slate-700 marker:text-[#F25129] marker:font-semibold" {...props} />
                    ),
                    li: ({ node, ...props }) => (
                      <li className="pl-1 leading-relaxed" {...props} />
                    ),
                    h1: ({ node, ...props }) => (
                      <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 mt-5 mb-2.5 first:mt-0 tracking-tight" {...props} />
                    ),
                    h2: ({ node, ...props }) => (
                      <h2 className="text-lg sm:text-xl font-bold text-slate-900 mt-4 mb-2 first:mt-0 tracking-tight" {...props} />
                    ),
                    h3: ({ node, ...props }) => (
                      <h3 className="text-base sm:text-lg font-bold text-slate-900 mt-3 mb-1.5 first:mt-0" {...props} />
                    ),
                    blockquote: ({ node, ...props }) => (
                      <blockquote className="border-l-4 border-orange-400 pl-4 py-2 italic my-3 text-slate-700 bg-orange-50/50 rounded-r-lg" {...props} />
                    ),
                    hr: ({ node, ...props }) => (
                      <hr className="my-4 border-slate-200" {...props} />
                    ),
                  }}
                >
                  {sanitizeEventDescription(value)}
                </ReactMarkdown>
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-10 text-center text-gray-400">
                <Sparkles className="w-8 h-8 text-gray-300 mb-2" />
                <p className="text-sm">No description entered yet.</p>
                <p className="text-xs text-gray-400 mt-1">Switch to Write tab to type or paste details.</p>
              </div>
            )}
          </div>
        )}

        {/* Editor Bottom Status Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2 bg-slate-50/90 border-t border-gray-100 text-xs text-gray-500">
          <div className="flex items-center gap-3">
            <span>
              <strong className="font-semibold text-slate-700">{charCount}</strong> characters (min {minCharacters})
            </span>
            <span className="text-gray-300">•</span>
            <span>
              <strong className="font-semibold text-slate-700">{wordCount}</strong> words
            </span>
          </div>
          <div className="flex items-center gap-2">
            {isReady ? (
              <span className="text-green-600 font-medium flex items-center gap-1">
                ✓ Ready
              </span>
            ) : (
              <span className="text-amber-600 font-medium">
                {minCharacters - charCount} more needed
              </span>
            )}
          </div>
        </div>
      </div>

      {error && <p className="mt-1.5 text-sm text-red-600 font-medium">{error}</p>}
    </div>
  );
};
