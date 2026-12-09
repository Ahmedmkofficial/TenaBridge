import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { LanguageSwitcher } from '@/components/language-switcher';
import { ThemeProvider } from '@/components/theme-provider';
import { ThemeToggle } from '@/components/theme-toggle';
import { IntlTestWrapper } from './test-utils';

const refreshMock = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    refresh: refreshMock,
  }),
}));

describe('theme and locale switching', () => {
  beforeEach(() => {
    refreshMock.mockReset();
    window.localStorage.clear();
    document.documentElement.classList.remove('dark');
    document.cookie = 'locale=; path=/; max-age=0';
  });

  it('toggles light and dark themes and persists preference', () => {
    render(
      <IntlTestWrapper locale="en">
        <ThemeProvider>
          <ThemeToggle />
        </ThemeProvider>
      </IntlTestWrapper>,
    );

    const toggle = screen.getByTestId('theme-toggle');
    expect(document.documentElement.classList.contains('dark')).toBe(false);

    fireEvent.click(toggle);
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(window.localStorage.getItem('tenabridge-theme')).toBe('dark');

    fireEvent.click(toggle);
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(window.localStorage.getItem('tenabridge-theme')).toBe('light');
  });

  it('switches locale cookie between English and Amharic and refreshes router', () => {
    render(
      <IntlTestWrapper locale="en">
        <LanguageSwitcher />
      </IntlTestWrapper>,
    );

    const amButton = screen.getByTestId('lang-am');
    const enButton = screen.getByTestId('lang-en');

    expect(enButton.getAttribute('aria-pressed')).toBe('true');
    expect(amButton.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(amButton);
    expect(document.cookie).toContain('locale=am');
    expect(refreshMock).toHaveBeenCalledTimes(1);

    fireEvent.click(enButton);
    expect(document.cookie).toContain('locale=en');
    expect(refreshMock).toHaveBeenCalledTimes(2);
  });
});
