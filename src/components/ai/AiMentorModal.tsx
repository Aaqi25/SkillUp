/**
 * SkillUp AI - Module 10: Interactive AI Career Mentor Modal
 * Provides personalized AI guidance, roadmap explanations, and contextual learning answers.
 * Operates gracefully with deterministic fallbacks when the Python AI service is offline.
 */

import React, { useState, useEffect, useRef } from 'react';
import {
  UserProfile,
  MentorChatResponse,
  AiServiceHealthStatus,
} from '../../types/index.js';
import { api } from '../../services/api.js';
import {
  Bot,
  Sparkles,
  Send,
  X,
  MessageSquare,
  Compass,
  ArrowRight,
  ShieldCheck,
  Zap,
  Activity,
  Layers,
} from 'lucide-react';

interface AiMentorModalProps {
  user: UserProfile;
  isOpen: boolean;
  onClose: () => void;
  onNavigateToRoadmap: () => void;
  onNavigateToProgress: () => void;
  onNavigateToResources: () => void;
  onNavigateToReassessment: () => void;
}

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  timestamp: string;
  suggestedActions?: string[];
  source?: 'ai_service' | 'deterministic_fallback';
}

export function AiMentorModal({
  user,
  isOpen,
  onClose,
  onNavigateToRoadmap,
  onNavigateToProgress,
  onNavigateToResources,
  onNavigateToReassessment,
}: AiMentorModalProps) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [health, setHealth] = useState<AiServiceHealthStatus | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // Initialize greeting and check AI health
  useEffect(() => {
    if (isOpen && messages.length === 0) {
      api.getAiStatus().then(setHealth).catch(() => null);

      setMessages([
        {
          id: 'welcome_1',
          sender: 'assistant',
          text: `Hi ${user.fullName || 'there'}! I'm your AI Career & Skill Mentor. I analyze your verified skills, roadmap gaps, and career goals to guide your learning journey. How can I help you today?`,
          timestamp: new Date().toISOString(),
          suggestedActions: [
            'Where should I start?',
            'How can I improve my readiness score?',
            'Explain my roadmap order',
          ],
        },
      ]);
    }
  }, [isOpen, messages.length, user.fullName]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (!isOpen) return null;

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || inputText).trim();
    if (!text || isSending) return;

    const userMsg: ChatMessage = {
      id: `usr_${Date.now()}`,
      sender: 'user',
      text,
      timestamp: new Date().toISOString(),
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText('');
    setIsSending(true);

    try {
      const response = await api.askAiMentor(text);
      const assistantMsg: ChatMessage = {
        id: `asst_${Date.now()}`,
        sender: 'assistant',
        text: response.reply,
        timestamp: response.timestamp,
        suggestedActions: response.suggestedActions,
        source: response.source,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err_${Date.now()}`,
          sender: 'assistant',
          text: `I had trouble connecting to the mentoring engine, but remember to focus on closing your roadmap gaps and taking reassessments to prove your growth!`,
          timestamp: new Date().toISOString(),
        },
      ]);
    } finally {
      setIsSending(false);
    }
  };

  const handleActionClick = (action: string) => {
    if (action.includes('Roadmap')) {
      onNavigateToRoadmap();
      onClose();
    } else if (action.includes('Progress') || action.includes('readiness')) {
      onNavigateToProgress();
      onClose();
    } else if (action.includes('Resources')) {
      onNavigateToResources();
      onClose();
    } else if (action.includes('Reassessment') || action.includes('reassess')) {
      onNavigateToReassessment();
      onClose();
    } else {
      handleSendMessage(action);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in">
      <div className="bg-slate-950 border border-slate-800 rounded-xl w-full max-w-2xl h-[80vh] flex flex-col shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="p-4 sm:p-5 border-b border-slate-800 flex items-center justify-between bg-slate-900/40">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-md bg-blue-600 flex items-center justify-center text-white shadow-sm shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-white tracking-tight">SkillUp AI Mentor</h3>
              </div>
              <p className="text-xs text-slate-400 flex items-center gap-1.5 mt-0.5">
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    health?.online ? 'bg-emerald-400' : 'bg-amber-400'
                  }`}
                ></span>
                {health?.online ? 'AI Service Connected' : 'Deterministic Mentor Active'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Message Stream */}
        <div className="flex-1 p-4 sm:p-6 overflow-y-auto space-y-4">
          {messages.map((msg) => {
            const isUser = msg.sender === 'user';
            return (
              <div
                key={msg.id}
                className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} space-y-2`}
              >
                <div
                  className={`max-w-[85%] rounded-lg p-3.5 text-sm leading-relaxed ${
                    isUser
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-slate-900 border border-slate-800 text-slate-200'
                  }`}
                >
                  {msg.text}
                </div>

                {/* Suggested Action Chips */}
                {!isUser && msg.suggestedActions && msg.suggestedActions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {msg.suggestedActions.map((action, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleActionClick(action)}
                        className="text-xs font-medium px-2.5 py-1 rounded-md bg-slate-900 hover:bg-slate-800 text-slate-300 hover:text-white border border-slate-800 hover:border-slate-700 transition-colors flex items-center gap-1.5"
                      >
                        {action}
                        <ArrowRight className="w-3 h-3" />
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {isSending && (
            <div className="flex items-center gap-2 text-slate-400 text-xs py-2">
              <div className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse"></div>
              <div className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse delay-100"></div>
              <div className="w-1.5 h-1.5 rounded-full bg-blue-600 animate-pulse delay-200"></div>
              <span>Formulating guidance...</span>
            </div>
          )}

          <div ref={messagesEndRef} />
        </div>

        {/* Input Bar */}
        <div className="p-4 border-t border-slate-800 bg-slate-900/40">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder="Ask your mentor anything about your skills, roadmap, or readiness..."
              className="flex-1 bg-slate-900 border border-slate-800 text-white placeholder-slate-500 text-sm rounded-md px-3.5 py-2.5 focus:outline-none focus:ring-1 focus:ring-blue-600 focus:border-blue-600"
            />
            <button
              type="submit"
              disabled={isSending || !inputText.trim()}
              className="p-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white rounded-md transition-all shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
