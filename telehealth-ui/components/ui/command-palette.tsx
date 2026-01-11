'use client';

import React, { useEffect, useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import {
  Search,
  User,
  FileText,
  Activity,
  AlertTriangle,
  Settings,
  Users,
  ClipboardList,
  LayoutDashboard,
  Brain,
  MessageSquare,
  X,
  ArrowRight,
} from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { useUIStore } from '@/store/uiStore';

interface SearchResult {
  id: string;
  type: 'patient' | 'care-plan' | 'alert' | 'page';
  title: string;
  subtitle?: string;
  href: string;
  icon: React.ReactNode;
}

// Mock search results - in production, this would call an API
const mockPatients: SearchResult[] = [
  { id: 'p1', type: 'patient', title: 'Maria Garcia', subtitle: 'MRN: 12345678 • Very High Risk', href: '/patients/P001', icon: <User className="h-4 w-4" /> },
  { id: 'p2', type: 'patient', title: 'John Smith', subtitle: 'MRN: 87654321 • High Risk', href: '/patients/P002', icon: <User className="h-4 w-4" /> },
  { id: 'p3', type: 'patient', title: 'Linda Johnson', subtitle: 'MRN: 11223344 • Medium Risk', href: '/patients/P003', icon: <User className="h-4 w-4" /> },
  { id: 'p4', type: 'patient', title: 'Robert Williams', subtitle: 'MRN: 55667788 • Low Risk', href: '/patients/P004', icon: <User className="h-4 w-4" /> },
];

const navigationItems: SearchResult[] = [
  { id: 'nav-dashboard', type: 'page', title: 'Dashboard', subtitle: 'Overview and analytics', href: '/dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: 'nav-patients', type: 'page', title: 'Patients', subtitle: 'Patient list and management', href: '/patients', icon: <Users className="h-4 w-4" /> },
  { id: 'nav-care-plans', type: 'page', title: 'Care Plans', subtitle: 'Active care plans', href: '/care-plans', icon: <ClipboardList className="h-4 w-4" /> },
  { id: 'nav-care-gaps', type: 'page', title: 'Care Gaps', subtitle: 'Quality measure gaps', href: '/care-gaps', icon: <AlertTriangle className="h-4 w-4" /> },
  { id: 'nav-alerts', type: 'page', title: 'Alerts', subtitle: 'Clinical alerts', href: '/alerts', icon: <Activity className="h-4 w-4" /> },
  { id: 'nav-chat', type: 'page', title: 'AI Chat', subtitle: 'SwarmCare AI Assistant', href: '/chat', icon: <MessageSquare className="h-4 w-4" /> },
  { id: 'nav-chronic', type: 'page', title: 'Chronic Care', subtitle: 'Care coordination', href: '/chronic-care', icon: <Brain className="h-4 w-4" /> },
  { id: 'nav-clinical', type: 'page', title: 'Clinical Workstation', subtitle: 'Patient workstation', href: '/clinical-workstation', icon: <FileText className="h-4 w-4" /> },
  { id: 'nav-settings', type: 'page', title: 'Settings', subtitle: 'System settings', href: '/admin/system', icon: <Settings className="h-4 w-4" /> },
];

export function CommandPalette() {
  const router = useRouter();
  const { isCommandPaletteOpen, setCommandPaletteOpen } = useUIStore();
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);

  // Filter results based on query
  const filteredResults = React.useMemo(() => {
    if (!query.trim()) {
      return [...navigationItems];
    }
    const lowerQuery = query.toLowerCase();
    const patients = mockPatients.filter(
      (p) => p.title.toLowerCase().includes(lowerQuery) || p.subtitle?.toLowerCase().includes(lowerQuery)
    );
    const pages = navigationItems.filter(
      (p) => p.title.toLowerCase().includes(lowerQuery) || p.subtitle?.toLowerCase().includes(lowerQuery)
    );
    return [...patients, ...pages];
  }, [query]);

  // Reset selection when results change
  useEffect(() => {
    setSelectedIndex(0);
  }, [filteredResults]);

  // Keyboard shortcut to open
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        setCommandPaletteOpen(!isCommandPaletteOpen);
      }
      if (e.key === 'Escape' && isCommandPaletteOpen) {
        setCommandPaletteOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isCommandPaletteOpen, setCommandPaletteOpen]);

  // Navigation within results
  const handleKeyNavigation = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev + 1) % filteredResults.length);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setSelectedIndex((prev) => (prev - 1 + filteredResults.length) % filteredResults.length);
      } else if (e.key === 'Enter' && filteredResults[selectedIndex]) {
        e.preventDefault();
        handleSelect(filteredResults[selectedIndex]);
      }
    },
    [filteredResults, selectedIndex]
  );

  const handleSelect = (result: SearchResult) => {
    setCommandPaletteOpen(false);
    setQuery('');
    router.push(result.href);
  };

  const handleClose = () => {
    setCommandPaletteOpen(false);
    setQuery('');
  };

  if (!isCommandPaletteOpen) return null;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm"
        onClick={handleClose}
      />

      {/* Command Palette */}
      <div className="fixed left-1/2 top-[20%] z-50 w-full max-w-xl -translate-x-1/2 p-4">
        <div className="overflow-hidden rounded-xl border bg-background shadow-2xl">
          {/* Search Input */}
          <div className="flex items-center border-b px-4">
            <Search className="h-5 w-5 text-muted-foreground" />
            <input
              type="text"
              placeholder="Search patients, pages, or actions..."
              className="flex-1 bg-transparent px-4 py-4 text-base outline-none placeholder:text-muted-foreground"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={handleKeyNavigation}
              autoFocus
            />
            <button
              onClick={handleClose}
              className="rounded p-1 hover:bg-muted"
            >
              <X className="h-5 w-5 text-muted-foreground" />
            </button>
          </div>

          {/* Results */}
          <div className="max-h-[400px] overflow-y-auto p-2">
            {filteredResults.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                <Search className="mx-auto h-8 w-8 mb-2 opacity-50" />
                <p>No results found for "{query}"</p>
              </div>
            ) : (
              <>
                {/* Group by type */}
                {query.trim() && filteredResults.some((r) => r.type === 'patient') && (
                  <div className="mb-2">
                    <p className="px-2 py-1 text-xs font-semibold text-muted-foreground uppercase">
                      Patients
                    </p>
                    {filteredResults
                      .filter((r) => r.type === 'patient')
                      .map((result, index) => {
                        const globalIndex = filteredResults.findIndex((r) => r.id === result.id);
                        return (
                          <ResultItem
                            key={result.id}
                            result={result}
                            isSelected={selectedIndex === globalIndex}
                            onSelect={() => handleSelect(result)}
                            onHover={() => setSelectedIndex(globalIndex)}
                          />
                        );
                      })}
                  </div>
                )}

                <div>
                  {query.trim() && filteredResults.some((r) => r.type === 'page') && (
                    <p className="px-2 py-1 text-xs font-semibold text-muted-foreground uppercase">
                      Pages
                    </p>
                  )}
                  {!query.trim() && (
                    <p className="px-2 py-1 text-xs font-semibold text-muted-foreground uppercase">
                      Quick Navigation
                    </p>
                  )}
                  {filteredResults
                    .filter((r) => r.type === 'page')
                    .map((result) => {
                      const globalIndex = filteredResults.findIndex((r) => r.id === result.id);
                      return (
                        <ResultItem
                          key={result.id}
                          result={result}
                          isSelected={selectedIndex === globalIndex}
                          onSelect={() => handleSelect(result)}
                          onHover={() => setSelectedIndex(globalIndex)}
                        />
                      );
                    })}
                </div>
              </>
            )}
          </div>

          {/* Footer */}
          <div className="border-t bg-muted/50 px-4 py-2">
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <div className="flex items-center gap-4">
                <span className="flex items-center gap-1">
                  <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">↑↓</kbd>
                  Navigate
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">↵</kbd>
                  Select
                </span>
                <span className="flex items-center gap-1">
                  <kbd className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px]">esc</kbd>
                  Close
                </span>
              </div>
              <span>SwarmCare Search</span>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}

function ResultItem({
  result,
  isSelected,
  onSelect,
  onHover,
}: {
  result: SearchResult;
  isSelected: boolean;
  onSelect: () => void;
  onHover: () => void;
}) {
  return (
    <button
      className={cn(
        'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors',
        isSelected ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'
      )}
      onClick={onSelect}
      onMouseEnter={onHover}
    >
      <div
        className={cn(
          'flex h-8 w-8 items-center justify-center rounded-lg',
          isSelected ? 'bg-primary-foreground/20' : 'bg-muted'
        )}
      >
        {result.icon}
      </div>
      <div className="flex-1 min-w-0">
        <p className="font-medium truncate">{result.title}</p>
        {result.subtitle && (
          <p
            className={cn(
              'text-xs truncate',
              isSelected ? 'text-primary-foreground/70' : 'text-muted-foreground'
            )}
          >
            {result.subtitle}
          </p>
        )}
      </div>
      <ArrowRight
        className={cn(
          'h-4 w-4 opacity-0 transition-opacity',
          isSelected && 'opacity-100'
        )}
      />
    </button>
  );
}

export default CommandPalette;
