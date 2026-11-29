
export type DeckType = 'rider-waite' | 'belline';

export interface Card {
  id: string;
  name: string;
  image: string;
  deck: DeckType;
  shortMeaning: string;
}

export interface ReadingState {
  deckType: DeckType | null;
  drawnCards: Card[];
  interpretation: Interpretation | null;
  isLoading: boolean;
  error: string | null;
}

export interface Interpretation {
  love: string;
  work: string;
  summary: string;
}

export interface SavedReading {
  id: string;
  date: string;
  deckType: DeckType;
  cards: Card[];
  interpretation: Interpretation;
}
