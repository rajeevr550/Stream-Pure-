import React, { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import {
  Menu,
  Mic,
  MicOff,
  Moon,
  Plus,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import type { ThemeMode, VideoItem } from '../types/video';
import { apiUrl, hasCustomApiBase, isCapacitorNative } from '../utils/api';
import { getSearchSuggestions } from '../utils/videoLogic';
import { suggestYouTubeClient } from '../utils/youtubeClientFallback';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstanceLike;

type VoiceSearchState = 'idle' | 'listening' | 'error' | 'unsupported';

interface HeaderProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onToggleSidebar: () => void;
  onGoHome: () => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSearchYouTube: (q: string) => void;
  onSelectVideo: (video: VideoItem) => void;
  onOpenAddModal: () => void;
  onOpenSettings: () => void;
  videos: VideoItem[];
}

export const Header: React.FC<HeaderProps> = ({
  theme,
  onToggleTheme,
  onToggleSidebar,
  onGoHome,
  searchQuery,
  onSearchChange,
  onSearchYouTube,
  onSelectVideo,
  onOpenAddModal,
  onOpenSettings,
  videos,
}) => {
  const [localQuery, setLocalQuery] = useState(searchQuery);
  const [isFocused, setIsFocused] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(-1);
  const [remoteSuggestions, setRemoteSuggestions] = useState<string[]>([]);
  const [isVoiceOpen, setIsVoiceOpen] = useState(false);
  const [voiceState, setVoiceState] = useState<VoiceSearchState>('idle');
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const suggestCacheRef = useRef<Map<string, string[]>>(new Map());
  const suggestAbortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const voiceCompletedRef = useRef(false);

  // Sync external clears (e.g. clicking StreamPure Home logo or Reset Search)
  useEffect(() => {
    setLocalQuery(searchQuery);
  }, [searchQuery]);

  const suggestions = getSearchSuggestions(videos, localQuery, 4);
  const trimmedQuery = localQuery.trim();
  const dedupedRemoteSuggestions = remoteSuggestions.filter(
    (term) => !suggestions.some((v) => v.title.toLowerCase() === term.toLowerCase()),
  );
  const totalDropdownItems = suggestions.length + dedupedRemoteSuggestions.length;
  const showDropdown = isFocused && trimmedQuery.length > 0;

  useEffect(() => {
    setHighlightedIndex(-1);
  }, [localQuery]);

  // Fetch fast live YouTube autocomplete query completions with client cache
  useEffect(() => {
    if (!isFocused || trimmedQuery.length < 2) {
      setRemoteSuggestions([]);
      return;
    }

    const cacheKey = trimmedQuery.toLowerCase();
    const cached = suggestCacheRef.current.get(cacheKey);
    if (cached) {
      setRemoteSuggestions(cached);
      return;
    }

    const timer = window.setTimeout(async () => {
      suggestAbortRef.current?.abort();
      const controller = new AbortController();
      suggestAbortRef.current = controller;

      try {
        let items: string[] = [];
        if (isCapacitorNative() && !hasCustomApiBase()) {
          items = await suggestYouTubeClient(trimmedQuery);
        } else {
          const res = await fetch(
            apiUrl(`/api/youtube/suggest?q=${encodeURIComponent(trimmedQuery)}`),
            { signal: controller.signal },
          );
          if (!res.ok) {
            if (isCapacitorNative()) {
              items = await suggestYouTubeClient(trimmedQuery);
            } else {
              return;
            }
          } else {
            const data = (await res.json()) as { suggestions?: string[] };
            items = Array.isArray(data.suggestions) ? data.suggestions.slice(0, 5) : [];
          }
        }
        if (suggestCacheRef.current.size >= 100) {
          const oldest = suggestCacheRef.current.keys().next().value;
          if (oldest !== undefined) suggestCacheRef.current.delete(oldest);
        }
        suggestCacheRef.current.set(cacheKey, items.slice(0, 5));
        setRemoteSuggestions(items.slice(0, 5));
      } catch {
        // Ignore aborted or transient suggest calls
      }
    }, 100);

    return () => window.clearTimeout(timer);
  }, [isFocused, trimmedQuery]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleInputChange = (nextVal: string) => {
    setLocalQuery(nextVal);
    setIsFocused(true);
    startTransition(() => {
      onSearchChange(nextVal);
    });
  };

  const submitVoiceTranscript = useCallback(
    (rawTranscript: string) => {
      const cleaned = rawTranscript.trim();
      if (!cleaned) return;
      voiceCompletedRef.current = true;
      setLocalQuery(cleaned);
      startTransition(() => {
        onSearchChange(cleaned);
      });
      onSearchYouTube(cleaned);
      setIsFocused(false);
      setIsVoiceOpen(false);
      setVoiceState('idle');
    },
    [onSearchChange, onSearchYouTube],
  );

  const stopVoiceSession = useCallback(() => {
    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore abort errors
      }
      recognitionRef.current = null;
    }
    setIsVoiceOpen(false);
    setVoiceState('idle');
    setVoiceError(null);
  }, []);

  const startVoiceSearch = useCallback(() => {
    setVoiceTranscript('');
    setVoiceError(null);
    voiceCompletedRef.current = false;

    const nativeBridge = (
      window as unknown as {
        StreamPureVoice?: { startVoiceSearch?: (lang: string) => void };
      }
    ).StreamPureVoice;

    if (nativeBridge?.startVoiceSearch) {
      setIsVoiceOpen(true);
      setVoiceState('listening');
      nativeBridge.startVoiceSearch(navigator.language || 'en-IN');
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: SpeechRecognitionCtor;
      webkitSpeechRecognition?: SpeechRecognitionCtor;
    };
    const Recognition = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!Recognition) {
      setIsVoiceOpen(true);
      setVoiceState('unsupported');
      setVoiceError(
        'Voice search is not supported in this browser. Type your search or use your keyboard microphone.',
      );
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore prior cleanup errors
      }
    }

    try {
      const recognition = new Recognition();
      recognition.lang = navigator.language || 'en-IN';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      recognition.onresult = (event) => {
        let combined = '';
        let hasFinal = false;
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result?.[0]?.transcript) {
            combined += result[0].transcript;
          }
          if (result?.isFinal) {
            hasFinal = true;
          }
        }
        const text = combined.trim();
        setVoiceTranscript(text);
        if (hasFinal && text) {
          submitVoiceTranscript(text);
        }
      };

      recognition.onerror = (event) => {
        if (voiceCompletedRef.current) return;
        const code = event?.error || 'unknown';
        if (code === 'aborted') return;
        setVoiceState('error');
        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setVoiceError('Microphone access was denied. Allow mic permission and try again.');
        } else if (code === 'no-speech') {
          setVoiceError('No speech detected. Tap the microphone and speak clearly.');
        } else if (code === 'audio-capture') {
          setVoiceError('No microphone was found on this device.');
        } else if (code === 'network') {
          setVoiceError('Voice recognition needs an active internet connection.');
        } else {
          setVoiceError('Could not recognize speech right now. Try again.');
        }
      };

      recognition.onend = () => {
        recognitionRef.current = null;
        if (voiceCompletedRef.current) return;
        setVoiceTranscript((latest) => {
          if (latest.trim()) {
            submitVoiceTranscript(latest);
          } else {
            setVoiceState((curr) => (curr === 'listening' ? 'error' : curr));
            setVoiceError((prev) => prev || 'No speech detected. Tap the microphone to try again.');
          }
          return latest;
        });
      };

      recognitionRef.current = recognition;
      setIsVoiceOpen(true);
      setVoiceState('listening');
      recognition.start();
    } catch {
      setIsVoiceOpen(true);
      setVoiceState('error');
      setVoiceError('Unable to start microphone right now. Please try again.');
    }
  }, [submitVoiceTranscript]);

  // Listen for native Android APK RecognizerIntent results
  useEffect(() => {
    const onNativeResult = (event: Event) => {
      const raw = event as CustomEvent<{ transcript?: string }> & { transcript?: string };
      const detail = raw.detail && typeof raw.detail === 'object' ? raw.detail : raw;
      const transcript = detail?.transcript?.trim();
      if (transcript) {
        submitVoiceTranscript(transcript);
      }
    };
    const onNativeError = (event: Event) => {
      const raw = event as CustomEvent<{ error?: string }> & { error?: string };
      const detail = raw.detail && typeof raw.detail === 'object' ? raw.detail : raw;
      const msg = detail?.error;
      if (!msg || msg === 'cancelled') {
        setIsVoiceOpen(false);
        setVoiceState('idle');
        return;
      }
      setIsVoiceOpen(true);
      setVoiceState('error');
      setVoiceError(msg);
    };

    window.addEventListener('streamPureVoiceResult', onNativeResult);
    window.addEventListener('streamPureVoiceError', onNativeError);
    return () => {
      window.removeEventListener('streamPureVoiceResult', onNativeResult);
      window.removeEventListener('streamPureVoiceError', onNativeError);
    };
  }, [submitVoiceTranscript]);

  useEffect(() => {
    if (!isVoiceOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        stopVoiceSession();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVoiceOpen, stopVoiceSession]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // Ignore unmount abort error
        }
      }
    };
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showDropdown || totalDropdownItems === 0) {
      if (e.key === 'Escape') {
        setIsFocused(false);
      }
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % totalDropdownItems);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) => (prev <= 0 ? totalDropdownItems - 1 : prev - 1));
    } else if (e.key === 'Enter' && highlightedIndex >= 0) {
      e.preventDefault();
      if (highlightedIndex < suggestions.length) {
        const chosen = suggestions[highlightedIndex];
        if (chosen) {
          onSelectVideo(chosen);
          setIsFocused(false);
        }
      } else {
        const term = dedupedRemoteSuggestions[highlightedIndex - suggestions.length];
        if (term) {
          setLocalQuery(term);
          onSearchYouTube(term);
          setIsFocused(false);
        }
      }
    } else if (e.key === 'Escape') {
      setIsFocused(false);
    }
  };

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur-md dark:border-[#272727] dark:bg-[#0f0f0f]/95">
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 px-3 py-1.5 sm:h-16 sm:flex-nowrap sm:gap-4 sm:px-5 sm:py-0">
        {/* Left: Sidebar Toggle, Brand Logo, Ad-Free Mode Badge */}
        <div className="order-1 flex min-w-0 shrink-0 items-center gap-1.5 sm:gap-3">
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label="Toggle navigation sidebar"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-neutral-700 transition-colors hover:bg-neutral-100 focus-visible:outline-2 focus-visible:outline-red-500 dark:text-neutral-200 dark:hover:bg-[#272727] sm:h-10 sm:w-10"
          >
            <Menu className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={onGoHome}
            aria-label="StreamPure Home"
            className="flex items-center gap-1.5 rounded-lg px-1 py-0.5 text-left focus-visible:outline-2 focus-visible:outline-red-500 sm:gap-2 sm:py-1"
          >
            <span className="flex h-7 w-9 shrink-0 items-center justify-center rounded-lg bg-red-600 text-white shadow-xs sm:h-8 sm:w-10">
              <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
                <path d="M8.5 6.2v11.6l9.5-5.8-9.5-5.8z" />
              </svg>
            </span>
            <span className="font-display text-base font-bold tracking-tight whitespace-nowrap text-[#0f0f0f] dark:text-white sm:text-xl">
              StreamPure
            </span>
          </button>
        </div>

        {/* Search Bar + Voice Search: Below top bar on mobile (< sm), centered in header on sm+ */}
        <div
          ref={containerRef}
          className="order-3 flex w-full items-center gap-1.5 sm:order-2 sm:mx-auto sm:max-w-xl sm:flex-1 sm:gap-2"
        >
          <div className="relative flex-1">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setIsFocused(false);
                const trimmed = localQuery.trim();
                if (trimmed) {
                  onSearchYouTube(trimmed);
                }
              }}
              className="flex w-full items-center"
            >
              <div className="relative flex w-full items-center">
                <label htmlFor="streampure-search" className="sr-only">
                  Search videos
                </label>
                <input
                  ref={searchInputRef}
                  id="streampure-search"
                  type="text"
                  inputMode="search"
                  dir="ltr"
                  enterKeyHint="search"
                  value={localQuery}
                  onChange={(e) => handleInputChange(e.target.value)}
                  onFocus={() => setIsFocused(true)}
                  onKeyDown={handleKeyDown}
                  placeholder="Search YouTube & StreamPure videos..."
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  className="h-8 w-full rounded-l-full border border-neutral-300 bg-neutral-50 pr-9 pl-4 text-sm text-[#0f0f0f] placeholder:text-neutral-500 focus:border-red-500 focus:bg-white focus:outline-none dark:border-[#303030] dark:bg-[#121212] dark:text-[#f1f1f1] dark:placeholder:text-neutral-400 dark:focus:border-red-500 dark:focus:bg-[#181818] sm:h-10"
                />
                <button
                  type="button"
                  tabIndex={localQuery ? 0 : -1}
                  aria-hidden={!localQuery}
                  onClick={() => {
                    setLocalQuery('');
                    onSearchChange('');
                    setIsFocused(false);
                  }}
                  aria-label="Clear search"
                  className={`absolute right-2 flex h-7 w-7 items-center justify-center rounded-full text-neutral-500 transition-opacity hover:bg-neutral-200 hover:text-neutral-800 dark:text-neutral-400 dark:hover:bg-[#2a2a2a] dark:hover:text-white ${
                    localQuery ? 'opacity-100' : 'pointer-events-none opacity-0'
                  }`}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <button
                type="submit"
                aria-label="Search"
                className="flex h-8 shrink-0 items-center justify-center rounded-r-full border border-l-0 border-neutral-300 bg-neutral-100 px-3.5 text-neutral-700 transition-colors hover:bg-neutral-200 dark:border-[#303030] dark:bg-[#222222] dark:text-neutral-200 dark:hover:bg-[#2c2c2c] sm:h-10 sm:px-4"
              >
                <Search className="h-4 w-4" />
              </button>
            </form>

            {/* Live Search Suggestions Dropdown */}
            {showDropdown && (
              <div
                role="listbox"
                aria-label="Search suggestions"
                className="absolute top-full right-0 left-0 z-50 mt-1.5 overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-xl dark:border-[#303030] dark:bg-[#1f1f1f]"
              >
              {(suggestions.length > 0 || dedupedRemoteSuggestions.length > 0) && (
                <ul className="py-1.5">
                  {suggestions.map((item, idx) => (
                    <li key={item.id}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={idx === highlightedIndex}
                        onClick={() => {
                          onSelectVideo(item);
                          setIsFocused(false);
                        }}
                        className={`flex w-full items-center gap-3 px-4 py-2 text-left text-sm transition-colors ${
                          idx === highlightedIndex
                            ? 'bg-neutral-100 dark:bg-[#2e2e2e]'
                            : 'hover:bg-neutral-100 dark:hover:bg-[#2a2a2a]'
                        }`}
                      >
                        <Search className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
                        <span className="min-w-0 flex-1 truncate font-medium text-[#0f0f0f] dark:text-[#f1f1f1]">
                          {item.title}
                        </span>
                        <span className="shrink-0 text-xs text-neutral-500 dark:text-neutral-400">
                          {item.channelName}
                        </span>
                      </button>
                    </li>
                  ))}
                  {dedupedRemoteSuggestions.map((term, rIdx) => {
                    const optionIdx = suggestions.length + rIdx;
                    return (
                      <li key={`yt-sug-${term}`}>
                        <button
                          type="button"
                          role="option"
                          aria-selected={optionIdx === highlightedIndex}
                          onClick={() => {
                            setLocalQuery(term);
                            onSearchYouTube(term);
                            setIsFocused(false);
                          }}
                          className={`flex w-full items-center gap-3 px-4 py-2 text-left text-sm transition-colors ${
                            optionIdx === highlightedIndex
                              ? 'bg-neutral-100 dark:bg-[#2e2e2e]'
                              : 'hover:bg-neutral-100 dark:hover:bg-[#2a2a2a]'
                          }`}
                        >
                          <Search className="h-3.5 w-3.5 shrink-0 text-red-500" />
                          <span className="min-w-0 flex-1 truncate text-[#0f0f0f] dark:text-[#f1f1f1]">
                            {term}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
              <button
                type="button"
                onClick={() => {
                  onSearchYouTube(trimmedQuery);
                  setIsFocused(false);
                }}
                className="flex w-full items-center gap-2.5 border-t border-neutral-200 px-4 py-2.5 text-left text-sm font-semibold text-red-600 transition-colors hover:bg-neutral-100 dark:border-[#303030] dark:text-red-400 dark:hover:bg-[#2a2a2a]"
              >
                <Search className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">
                  Search YouTube for &ldquo;{trimmedQuery}&rdquo;
                </span>
              </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={startVoiceSearch}
            data-testid="voice-search-btn"
            aria-label="Search with your voice"
            title="Search with your voice"
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-red-500 sm:h-10 sm:w-10 ${
              voiceState === 'listening'
                ? 'animate-pulse border-red-500 bg-red-600 text-white'
                : 'border-neutral-200 bg-neutral-100 text-neutral-700 hover:bg-neutral-200 dark:border-[#303030] dark:bg-[#222222] dark:text-neutral-200 dark:hover:bg-[#2e2e2e]'
            }`}
          >
            <Mic className="h-4 w-4" />
          </button>
        </div>

        {/* Right: + Add Video, Dark/Light Theme Toggle */}
        <div className="order-2 flex shrink-0 items-center gap-1.5 sm:order-3 sm:gap-2">
          <button
            type="button"
            onClick={onOpenAddModal}
            className="flex h-8 items-center gap-1.5 rounded-full bg-red-600 px-2.5 text-xs font-semibold whitespace-nowrap text-white transition-colors hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500 sm:h-10 sm:px-4 sm:text-sm"
          >
            <Plus className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="hidden sm:inline">Add Video</span>
            <span className="sm:hidden">Add</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
            className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-200 bg-neutral-100 text-neutral-700 transition-colors hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-red-500 dark:border-[#303030] dark:bg-[#222222] dark:text-neutral-200 dark:hover:bg-[#2e2e2e] sm:h-10 sm:w-10"
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            data-testid="open-settings-btn"
            aria-label="Open settings"
            title="Settings & Controls"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-neutral-200 bg-neutral-100 text-neutral-700 transition-colors hover:bg-neutral-200 focus-visible:outline-2 focus-visible:outline-red-500 dark:border-[#303030] dark:bg-[#222222] dark:text-neutral-200 dark:hover:bg-[#2e2e2e] sm:h-10 sm:w-10"
          >
            <Settings className="h-4 w-4" />
          </button>
        </div>
        </div>
      </header>

      {/* Voice Search Listening / Status Modal */}
      {isVoiceOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Voice search"
          data-testid="voice-search-modal"
          onClick={stopVoiceSession}
          className="fixed inset-0 z-[90] flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-neutral-200 bg-white p-6 text-center shadow-2xl dark:border-[#2e2e2e] dark:bg-[#181818]"
          >
            <div className="flex justify-end">
              <button
                type="button"
                onClick={stopVoiceSession}
                aria-label="Close voice search"
                className="flex h-8 w-8 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100 hover:text-[#0f0f0f] dark:text-neutral-400 dark:hover:bg-[#2a2a2a] dark:hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mx-auto mt-1 flex h-20 w-20 items-center justify-center">
              {voiceState === 'listening' ? (
                <div className="relative flex h-18 w-18 items-center justify-center rounded-full bg-red-600 text-white shadow-lg shadow-red-600/35">
                  <span
                    aria-hidden="true"
                    className="absolute inset-0 animate-ping rounded-full bg-red-500/40"
                  />
                  <Mic className="relative h-8 w-8" />
                </div>
              ) : (
                <button
                  type="button"
                  onClick={voiceState === 'error' ? startVoiceSearch : stopVoiceSession}
                  aria-label={voiceState === 'error' ? 'Retry voice search' : 'Microphone unavailable'}
                  className="flex h-18 w-18 items-center justify-center rounded-full bg-neutral-100 text-neutral-600 transition-colors hover:bg-neutral-200 dark:bg-[#262626] dark:text-neutral-300 dark:hover:bg-[#323232]"
                >
                  <MicOff className="h-7 w-7" />
                </button>
              )}
            </div>

            <h2 className="mt-4 font-display text-lg font-bold text-[#0f0f0f] dark:text-white">
              {voiceState === 'listening'
                ? 'Listening...'
                : voiceState === 'unsupported'
                  ? 'Voice Search Unavailable'
                  : 'Try Again'}
            </h2>

            <p className="mt-2 min-h-10 text-sm text-neutral-600 dark:text-neutral-300">
              {voiceState === 'listening'
                ? voiceTranscript || 'Speak now — e.g. "new hindi song"'
                : voiceError}
            </p>

            <div className="mt-5 flex items-center justify-center gap-2.5">
              {voiceState === 'error' && (
                <button
                  type="button"
                  onClick={startVoiceSearch}
                  className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700"
                >
                  <Mic className="h-3.5 w-3.5" />
                  Tap to Speak
                </button>
              )}
              {voiceState === 'unsupported' && (
                <button
                  type="button"
                  onClick={() => {
                    stopVoiceSession();
                    window.setTimeout(() => searchInputRef.current?.focus(), 60);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700"
                >
                  <Search className="h-3.5 w-3.5" />
                  Type Search
                </button>
              )}
              <button
                type="button"
                onClick={stopVoiceSession}
                className="rounded-full border border-neutral-300 px-4 py-2 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-100 dark:border-[#343434] dark:text-neutral-200 dark:hover:bg-[#262626]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
