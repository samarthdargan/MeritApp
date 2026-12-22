import { describe, expect, it } from 'vitest';
import JSZip from 'jszip';
import { buildAnnotatedHtmlExport } from '../../src/core/exporter/annotatedHtmlExporter';
import {
  importZipArchive,
  rewriteHtmlResources,
  sanitizeHtmlForSafeMode,
} from '../../src/core/importer/htmlImporter';
import { MarginSearchEngine } from '../../src/core/search/searchEngine';
import type { Annotation, MarginDocument } from '../../src/shared/types';

describe('HTML Importer, Sanitizer, Local Search & Annotated HTML Exporter', () => {
  it('strips untrusted scripts and event handlers in Safe Mode while preserving tables, math, and styles', () => {
    const hostileHtml = `
      <!doctype html>
      <html>
        <head>
          <style>table { border-collapse: collapse; }</style>
          <script>window.__hacked = true;</script>
        </head>
        <body onload="alert(1)">
          <h1>Quantum Mechanics</h1>
          <a href="javascript:alert(2)" onclick="steal()">Bad link</a>
          <table><tr><th>Equation</th><td><math><mi>E</mi><mo>=</mo><mi>m</mi><msup><mi>c</mi><mn>2</mn></msup></math></td></tr></table>
        </body>
      </html>
    `;

    const sanitized = sanitizeHtmlForSafeMode(hostileHtml);
    expect(sanitized).not.toContain('<script>');
    expect(sanitized).not.toContain('onload=');
    expect(sanitized).not.toContain('onclick=');
    expect(sanitized).not.toContain('javascript:');
    expect(sanitized).toContain('<table>');
    expect(sanitized).toContain('<math>');
    expect(sanitized).toContain('border-collapse');
  });

  it('imports ZIP archives with CSS/image resources and reports missing references', async () => {
    const zip = new JSZip();
    zip.file(
      'course/index.html',
      `<html><head><title>EAG Session 1</title><link rel="stylesheet" href="assets/style.css"></head>
       <body><h1>AI Agents</h1><img src="assets/diagram.svg"><img src="assets/missing.png"></body></html>`,
    );
    zip.file('course/assets/style.css', 'h1 { color: teal; }');
    zip.file('course/assets/diagram.svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>');

    const blob = await zip.generateAsync({ type: 'blob' });
    const file = new File([blob], 'course.zip', { type: 'application/zip' });
    const pkgs = await importZipArchive(file);

    expect(pkgs).toHaveLength(1);
    expect(pkgs[0].title).toBe('EAG Session 1');
    expect(pkgs[0].resources).toHaveLength(2);
    expect(pkgs[0].missingReferences).toEqual(['assets/missing.png']);

    const rewritten = rewriteHtmlResources(
      pkgs[0].htmlContent,
      pkgs[0].resources,
      (_data, mime) => `blob:test/${mime}`,
    );
    expect(rewritten.html).toContain('blob:test/text/css');
    expect(rewritten.html).toContain('blob:test/image/svg+xml');
    expect(rewritten.missingResources).toEqual(['assets/missing.png']);
  });

  it('Mandatory Test 8: searches across titles, document content, highlights, notes, and tags', () => {
    const now = Date.now();
    const doc: MarginDocument = {
      id: 'd1',
      type: 'html',
      title: 'Attention & Embeddings',
      url: 'margin-local://d1/attention.html',
      normalizedUrl: 'margin-local://d1/attention.html',
      domain: 'Local HTML',
      favicon: null,
      notebookIds: ['nb1'],
      tags: ['ai'],
      status: 'reading',
      readingProgress: 40,
      scrollPosition: 0,
      wordCount: 500,
      estimatedReadMinutes: 3,
      interactiveMode: false,
      sourceFilename: 'attention.html',
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: now,
      deletedAt: null,
      syncVersion: 1,
    };

    const ann: Annotation = {
      id: 'a1',
      documentId: 'd1',
      type: 'highlight',
      color: 'blue',
      exactText: 'Scaled dot-product attention prevents vanishing gradients',
      prefix: '',
      suffix: '',
      startOffset: 0,
      endOffset: 56,
      domPath: 'p:nth-of-type(1)',
      paragraphId: 'p1',
      fingerprint: 'xyz',
      note: 'Divide by square root of dk to stabilize softmax',
      tags: ['softmax', 'exam'],
      isFavorite: true,
      needsRevision: true,
      isDoubt: false,
      anchorStatus: 'anchored',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncVersion: 1,
    };

    const search = new MarginSearchEngine();
    search.rebuild([{ doc, textContent: 'Transformers and multi-head self-attention.' }], [ann]);

    const noteMatches = search.search('stabilize softmax', { kind: 'note' });
    expect(noteMatches).toHaveLength(1);
    expect(noteMatches[0].annotationId).toBe('a1');
    expect(noteMatches[0].documentId).toBe('d1');

    const colorFiltered = search.search('vanishing', { color: 'blue' });
    expect(colorFiltered).toHaveLength(1);
    expect(search.search('vanishing', { color: 'pink' })).toHaveLength(0);
  });

  it('Mandatory Test 9: exports self-contained annotated HTML with highlights and notes panel', () => {
    const now = Date.now();
    const doc: MarginDocument = {
      id: 'd2',
      type: 'html',
      title: 'Gradient Descent Notes',
      url: 'margin-local://d2/gd.html',
      normalizedUrl: 'margin-local://d2/gd.html',
      domain: 'Local HTML',
      favicon: null,
      notebookIds: [],
      tags: [],
      status: 'completed',
      readingProgress: 100,
      scrollPosition: 0,
      wordCount: 120,
      estimatedReadMinutes: 1,
      interactiveMode: false,
      sourceFilename: 'gd.html',
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: now,
      deletedAt: null,
      syncVersion: 1,
    };

    const html = '<!doctype html><html><body><h1>Gradient Descent</h1><p>Learning rate controls step size during optimization.</p></body></html>';
    const ann: Annotation = {
      id: 'a2',
      documentId: 'd2',
      type: 'highlight',
      color: 'yellow',
      exactText: 'Learning rate controls step size',
      prefix: 'Gradient Descent',
      suffix: ' during optimization.',
      startOffset: 16,
      endOffset: 48,
      domPath: 'p:nth-of-type(1)',
      paragraphId: 'p:nth-of-type(1)',
      fingerprint: 'fp',
      note: 'Too high causes divergence!',
      tags: ['ml'],
      isFavorite: false,
      needsRevision: true,
      isDoubt: false,
      anchorStatus: 'anchored',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      syncVersion: 1,
    };

    const exported = buildAnnotatedHtmlExport({
      document: doc,
      htmlContent: html,
      annotations: [ann],
    });

    expect(exported).toContain('margin-hl');
    expect(exported).toContain('Learning rate controls step size');
    expect(exported).toContain('Too high causes divergence!');
    expect(exported).toContain('#margin-export-panel');
    expect(exported).toContain('@media print');
  });
});
