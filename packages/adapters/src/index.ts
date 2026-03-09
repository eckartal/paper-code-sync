import type { AdapterCapability, DetectedState, Framework } from "@paper-sync/contracts";

export type DetectionResult = {
  frameworks: Framework[];
};

export interface FrameworkAdapter {
  framework: Framework;
  capability: AdapterCapability;
  detect(files: string[]): boolean;
  extractStates(filePath: string, source: string): DetectedState[];
}

export class AdapterRegistry {
  constructor(private readonly adapters: FrameworkAdapter[]) {}

  detectFrameworks(files: string[]): DetectionResult {
    const matched = this.adapters.filter((adapter) => adapter.detect(files)).map((a) => a.framework);
    return {
      frameworks: matched.length > 0 ? matched : ["unknown"]
    };
  }

  listCapabilities(): AdapterCapability[] {
    return this.adapters.map((adapter) => adapter.capability);
  }

  extractStates(filePath: string, source: string): DetectedState[] {
    const matching = this.adapters.filter((adapter) => adapter.detect([filePath]));
    return matching.flatMap((adapter) => adapter.extractStates(filePath, source));
  }
}

export const defaultAdapters: FrameworkAdapter[] = [
  {
    framework: "swiftui",
    capability: {
      framework: "swiftui",
      detect: "patch",
      extractStates: "propose",
      patch: "propose",
      notes: "Tier-1 in progress"
    },
    detect: (files) => files.some((f) => f.endsWith(".swift")),
    extractStates: (filePath, source) => extractSwiftUiStates(filePath, source)
  },
  {
    framework: "react",
    capability: {
      framework: "react",
      detect: "patch",
      extractStates: "propose",
      patch: "propose",
      notes: "Tier-1 in progress"
    },
    detect: (files) => files.some((f) => f.endsWith(".tsx") || f.endsWith(".jsx")),
    extractStates: (filePath, source) => extractReactStates(filePath, source)
  },
  {
    framework: "flutter",
    capability: {
      framework: "flutter",
      detect: "patch",
      extractStates: "detect",
      patch: "detect",
      notes: "Tier-2"
    },
    detect: (files) => files.some((f) => f.endsWith(".dart")),
    extractStates: (filePath, source) => extractFlutterStates(filePath, source)
  },
  {
    framework: "compose",
    capability: {
      framework: "compose",
      detect: "patch",
      extractStates: "detect",
      patch: "detect",
      notes: "Tier-2"
    },
    detect: (files) => files.some((f) => f.endsWith(".kt")),
    extractStates: (filePath, source) => extractComposeStates(filePath, source)
  }
];

function extractSwiftUiStates(filePath: string, source: string): DetectedState[] {
  const states: DetectedState[] = [];
  const structRegex = /struct\s+([A-Za-z0-9_]+)\s*:\s*View/g;
  const stateRegex = /@State(?:\([^)]*\))?\s+(?:private\s+)?var\s+([A-Za-z0-9_]+)/g;

  const symbols = collectMatches(source, structRegex, 1);
  const stateKeys = collectMatches(source, stateRegex, 1);

  for (const symbol of symbols) {
    if (stateKeys.length === 0) {
      states.push({
        id: `${filePath}:${symbol}`,
        framework: "swiftui",
        filePath,
        symbol,
        screenName: symbol
      });
      continue;
    }
    for (const stateKey of stateKeys) {
      states.push({
        id: `${filePath}:${symbol}:${stateKey}`,
        framework: "swiftui",
        filePath,
        symbol,
        stateKey,
        screenName: symbol
      });
    }
  }
  return states;
}

function extractReactStates(filePath: string, source: string): DetectedState[] {
  const states: DetectedState[] = [];
  const componentRegex = /(?:function|const)\s+([A-Z][A-Za-z0-9_]*)/g;
  const stateRegex = /useState(?:<[^>]+>)?\s*\([^)]*\)\s*;\s*|const\s*\[\s*([A-Za-z0-9_]+)\s*,/g;

  const components = collectMatches(source, componentRegex, 1);
  const stateKeys = collectMatches(source, stateRegex, 1).filter(Boolean);

  for (const symbol of components) {
    if (stateKeys.length === 0) {
      states.push({
        id: `${filePath}:${symbol}`,
        framework: "react",
        filePath,
        symbol,
        screenName: symbol
      });
      continue;
    }
    for (const stateKey of stateKeys) {
      states.push({
        id: `${filePath}:${symbol}:${stateKey}`,
        framework: "react",
        filePath,
        symbol,
        stateKey,
        screenName: symbol
      });
    }
  }
  return states;
}

function extractFlutterStates(filePath: string, source: string): DetectedState[] {
  const classRegex = /class\s+([A-Za-z0-9_]+)\s+extends\s+(?:StatefulWidget|StatelessWidget)/g;
  const symbols = collectMatches(source, classRegex, 1);
  return symbols.map((symbol) => ({
    id: `${filePath}:${symbol}`,
    framework: "flutter",
    filePath,
    symbol,
    screenName: symbol
  }));
}

function extractComposeStates(filePath: string, source: string): DetectedState[] {
  const composableRegex = /@Composable[\s\S]*?fun\s+([A-Za-z0-9_]+)\s*\(/g;
  const symbols = collectMatches(source, composableRegex, 1);
  return symbols.map((symbol) => ({
    id: `${filePath}:${symbol}`,
    framework: "compose",
    filePath,
    symbol,
    screenName: symbol
  }));
}

function collectMatches(source: string, regex: RegExp, capture: number): string[] {
  const values: string[] = [];
  for (const match of source.matchAll(regex)) {
    const value = match[capture];
    if (value) {
      values.push(value);
    }
  }
  return [...new Set(values)];
}
