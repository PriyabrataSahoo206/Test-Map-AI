const BLOCKED_PLACEHOLDER_PATTERNS: ReadonlyArray<RegExp> = [
  /^(test|testing|tester|demo|sample|example|asdf|asd|qwerty|qwert|zxcv|foo|bar|baz|abc|xyz|null|none|na|n\/a|tbd|todo|placeholder|dummy|fake|temp|tmp)$/i,
  /^lorem(\s+ipsum)?$/i,
  /^(1234|12345|123456|0000|1111|9999|1234567890?)$/,
  /^(.)\1{3,}$/,
];

const BLOCKED_TOKEN_WORDS = new Set([
  'test',
  'testing',
  'demo',
  'sample',
  'asdf',
  'qwerty',
  'lorem',
  'ipsum',
  'placeholder',
  'dummy',
]);

export function detectPlaceholderInput(raw: string): string | null {
  const value = String(raw ?? '').trim();
  if (!value) return 'This field is required.';

  for (const pattern of BLOCKED_PLACEHOLDER_PATTERNS) {
    if (pattern.test(value)) {
      return `Placeholder value "${value}" is blocked. Please enter a real preference.`;
    }
  }

  const tokens = value.toLowerCase().split(/[\s,_-]+/).filter(Boolean);
  if (tokens.length > 0 && tokens.every((t) => BLOCKED_TOKEN_WORDS.has(t))) {
    return `Placeholder value "${value}" is blocked. Please enter a real preference.`;
  }

  return null;
}

export interface RecommendValidationResult {
  valid: boolean;
  errors: Partial<Record<'area' | 'budget' | 'meal' | 'diet' | 'familiarQuery', string>>;
}

export function validateRecommendInputs(input: {
  area?: string;
  budget?: string | number;
  meal?: string;
  diet?: string;
  familiarQuery?: string;
}): RecommendValidationResult {
  const errors: RecommendValidationResult['errors'] = {};

  const area = String(input.area ?? '').trim();
  const areaIssue = detectPlaceholderInput(area);
  if (areaIssue) {
    errors.area = areaIssue;
  }

  const budgetRaw = String(input.budget ?? '').trim();
  const budgetIssue = budgetRaw ? detectPlaceholderInput(budgetRaw) : 'Enter your maximum budget in INR.';
  if (budgetIssue) {
    errors.budget = budgetIssue;
  } else {
    const budgetNum = Number(budgetRaw);
    if (!Number.isFinite(budgetNum) || budgetNum <= 0) {
      errors.budget = 'Budget must be a positive amount in INR.';
    } else if (budgetNum < 40 || budgetNum > 2000) {
      errors.budget = 'Budget must be between ₹40 and ₹2,000.';
    }
  }

  const meal = String(input.meal ?? '').trim();
  const mealIssue = detectPlaceholderInput(meal);
  if (mealIssue) {
    errors.meal = mealIssue;
  }

  const diet = String(input.diet ?? '').trim();
  const dietIssue = detectPlaceholderInput(diet);
  if (dietIssue) {
    errors.diet = dietIssue;
  }

  const familiar = String(input.familiarQuery ?? '').trim();
  if (familiar) {
    const familiarIssue = detectPlaceholderInput(familiar);
    if (familiarIssue) {
      errors.familiarQuery = familiarIssue;
    }
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}
