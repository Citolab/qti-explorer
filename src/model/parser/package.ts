import type { AssessmentPackage, AssessmentStimulus, AssessmentItem, AssessmentTest, Diagnostic, PackageFile } from '../types';
import { fileText, findFile } from '../package/files';
import { validatePackage } from '../analysis/validate';
import { parseItem, parseStimulus } from './item';
import { isItemResource, isQti2Resource, isStimulusResource, isTestResource, parseManifest } from './manifest';
import { parseTest } from './test';
import { parseXml } from './xml';

type Kind = 'test' | 'item' | 'stimulus' | 'section' | 'manifest' | 'qti2' | 'other';

function sniffRoot(text: string): string | undefined {
  const m = text.replace(/<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>]*>/g, '').match(/<([A-Za-z_][\w.:-]*)/);
  return m?.[1].replace(/^.*:/, '');
}

function kindOfRoot(root: string | undefined): Kind {
  switch (root) {
    case 'qti-assessment-test':
      return 'test';
    case 'qti-assessment-item':
      return 'item';
    case 'qti-assessment-stimulus':
      return 'stimulus';
    case 'qti-assessment-section':
      return 'section';
    case 'manifest':
      return 'manifest';
    case 'assessmentItem':
    case 'assessmentTest':
    case 'assessmentStimulus':
      return 'qti2';
    default:
      return 'other';
  }
}

/**
 * Builds the Assessment Model from an in-memory file map.
 *
 * The manifest drives discovery; XML files the manifest does not list are still classified
 * by their root element so that incomplete manifests can be explored (with a diagnostic).
 */
export function loadPackage(name: string, files: Map<string, PackageFile>): AssessmentPackage {
  const diagnostics: Diagnostic[] = [];
  const items = new Map<string, AssessmentItem>();
  const stimuli = new Map<string, AssessmentStimulus>();
  const tests: AssessmentTest[] = [];

  const manifestFile = findFile(files, 'imsmanifest.xml');
  let manifest;
  if (manifestFile) {
    try {
      manifest = parseManifest(fileText(manifestFile), manifestFile.path, diagnostics);
    } catch (e) {
      diagnostics.push({ code: 'xml.parse', severity: 'error', file: manifestFile.path, message: (e as Error).message });
    }
  } else {
    diagnostics.push({
      code: 'manifest.missing',
      severity: 'warning',
      message: 'No imsmanifest.xml found. Files are classified by their XML root element instead.'
    });
  }

  // Classify all XML files.
  const kinds = new Map<string, Kind>();
  for (const f of files.values()) {
    if (!f.path.toLowerCase().endsWith('.xml')) continue;
    kinds.set(f.path, kindOfRoot(sniffRoot(fileText(f).slice(0, 4096))));
  }

  const manifestListed = new Set<string>();
  if (manifest) {
    for (const r of manifest.resources) {
      if (r.href) manifestListed.add(r.href);
      if (isQti2Resource(r.type)) {
        diagnostics.push({
          code: 'package.qti2',
          severity: 'error',
          file: manifest.file,
          message: `Resource ${r.identifier} is QTI 2.x (${r.type}). Only QTI 3 is supported.`
        });
      }
      const qti = isTestResource(r.type) || isItemResource(r.type) || isStimulusResource(r.type);
      if (qti && r.href && !findFile(files, r.href)) {
        diagnostics.push({
          code: 'manifest.missing-file',
          severity: 'error',
          file: manifest.file,
          message: `Manifest resource ${r.identifier} references ${r.href}, which is not in the package.`
        });
      }
      for (const dep of r.dependencies) {
        if (!manifest.resources.some(o => o.identifier === dep)) {
          diagnostics.push({
            code: 'manifest.missing-dependency',
            severity: 'warning',
            file: manifest.file,
            message: `Manifest resource ${r.identifier} depends on unknown resource ${dep}.`
          });
        }
      }
    }
  }

  for (const [path, kind] of kinds) {
    const f = files.get(path)!;
    if (kind === 'qti2') {
      diagnostics.push({ code: 'package.qti2', severity: 'error', file: path, message: `${path} is QTI 2.x. Only QTI 3 is supported.` });
      continue;
    }
    if (manifest && (kind === 'item' || kind === 'stimulus' || kind === 'test') && !manifestListed.has(path)) {
      diagnostics.push({
        code: 'manifest.unlisted',
        severity: 'info',
        file: path,
        message: `${path} is a QTI ${kind} that is not listed as a resource in the manifest.`
      });
    }
    try {
      if (kind === 'item') items.set(path, parseItem(fileText(f), path, diagnostics));
      else if (kind === 'stimulus') stimuli.set(path, parseStimulus(fileText(f), path, diagnostics));
    } catch (e) {
      diagnostics.push({ code: 'xml.parse', severity: 'error', file: path, message: (e as Error).message });
    }
  }

  // Tests: manifest test resources first (in manifest order), then any unlisted test files.
  const testPaths: string[] = [];
  if (manifest) {
    for (const r of manifest.resources) {
      if (isTestResource(r.type) && r.href) {
        const f = findFile(files, r.href);
        if (f) testPaths.push(f.path);
      }
    }
  }
  for (const [path, kind] of kinds) if (kind === 'test' && !testPaths.includes(path)) testPaths.push(path);

  const usedIds = new Set<string>();
  for (const path of testPaths) {
    try {
      // Validate well-formedness up front so errors are attributed to the right file.
      parseXml(fileText(files.get(path)!), path);
      tests.push(parseTest(fileText(files.get(path)!), path, { files, items, diagnostics, usedIds }));
    } catch (e) {
      diagnostics.push({ code: 'test.parse', severity: 'error', file: path, message: (e as Error).message });
    }
  }
  if (!testPaths.length) {
    diagnostics.push({
      code: 'package.no-test',
      severity: items.size ? 'info' : 'error',
      message: items.size
        ? 'The package contains no qti-assessment-test. Items are shown without test structure; use the item logic view to explore them.'
        : 'The package contains no QTI 3 assessment test or items.'
    });
  }

  const referenced = new Set<string>();
  const visit = (children: AssessmentTest['testParts'][number]['children']) => {
    for (const c of children) {
      if (c.kind === 'itemRef') referenced.add(c.resolvedPath);
      else visit(c.children);
    }
  };
  tests.forEach(t => t.testParts.forEach(tp => visit(tp.children)));
  const unreferencedItems = [...items.keys()].filter(p => !referenced.has(p)).sort();

  const pkg: AssessmentPackage = {
    name,
    files,
    manifest,
    tests,
    items,
    stimuli,
    unreferencedItems,
    diagnostics
  };
  validatePackage(pkg);
  return pkg;
}
