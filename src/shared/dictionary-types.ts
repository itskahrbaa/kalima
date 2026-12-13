export interface DictionaryMeaning {
  partOfSpeech: string;
  definitions: { definition: string; example?: string }[];
  synonyms: string[];
}

export interface DictionaryEntry {
  word: string;
  phonetic?: string;
  /** Recorded pronunciation (https), when the dictionary has one. */
  audioUrl?: string;
  meanings: DictionaryMeaning[];
}
