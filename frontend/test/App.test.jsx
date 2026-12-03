import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../src/App.jsx';

describe('@divyang/frontend Phase 0 accessible shell', () => {
  it('renders semantic landmarks, skip link, and externalized EN/HI copy', () => {
    render(<App />);

    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'Divyang Talent & Enterprise Marketplace Platform',
      }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'हिन्दी' }));

    expect(document.documentElement.lang).toBe('hi');
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: 'दिव्यांग प्रतिभा एवं उद्यम बाज़ार मंच',
      }),
    ).toBeInTheDocument();
  });
});
