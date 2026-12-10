/**
 * ES-1003: the gender radio has two options, but stored data also holds blank (25), NULL (70) and other codes ('Q').
 * Those used to be shown as Male and saved back as 'M' by any edit. This keeps them as they were.
 */
export interface SexFields {
  gender: 'male' | 'female' | '';
  /** the stored code when it is neither M nor F (kept so a save writes it back unchanged) */
  sexOther: string;
}

export function sexFields(raw: unknown): SexFields {
  const code = String(raw ?? '').trim();
  const lower = code.toLowerCase();
  if (lower === 'f' || lower === 'female') return { gender: 'female', sexOther: '' };
  if (lower === 'm' || lower === 'male') return { gender: 'male', sexOther: '' };
  return { gender: '', sexOther: code };
}

/** What a save sends as `sex`. */
export function sexForSave(gender: string, sexOther: string): string {
  return gender === 'female' ? 'F' : gender === 'male' ? 'M' : (sexOther || '');
}
