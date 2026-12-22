import { describe, expect, it } from 'vitest';
import { extractDomain, normalizeUrl } from '../../src/shared/url';

describe('URL normalization and domain extraction', () => {
  it('strips tracking params, trailing slashes, and plain hashes while keeping meaningful query params', () => {
    const raw = 'https://WWW.Example.com/docs/intro/?utm_source=twitter&id=42&fbclid=abc#section-2';
    expect(normalizeUrl(raw)).toBe('https://www.example.com/docs/intro?id=42');
  });

  it('preserves SPA hash routes', () => {
    const raw = 'https://app.example.com/#/course/session-1';
    expect(normalizeUrl(raw)).toBe('https://app.example.com/#/course/session-1');
  });

  it('preserves margin-local URLs untouched', () => {
    const raw = 'margin-local://1234/session1.html';
    expect(normalizeUrl(raw)).toBe(raw);
    expect(extractDomain(raw)).toBe('Local HTML');
  });

  it('extracts clean domain without www prefix', () => {
    expect(extractDomain('https://www.arxiv.org/abs/1706.03762')).toBe('arxiv.org');
  });
});
