# ADR-0021: What the app learns: one row per phrase and per word

- Status: Accepted (2026-12-30)
- Date: 2026-12-28

## Context
LRN-01 and LRN-02 (the app remembers the category of the whole detail and of each word). Joaquin warned that it could grow
without limit: thousands of words in the dictionary and endless combinations (2026-12-28).

It only keeps what he really loads, not the dictionary nor the possible combinations. Measured with an exaggerated case:
150 expenses a month for 10 years, each with a phrase and 4 words never used before. That is 18,000 phrases and 72,000
words: 2.2 MB (1 MB compressed), and finding the category of a phrase takes about one millionth of a second. The free plan
of D1 allows 5 GB. Real use repeats most words, so it will be far below.

## Decision
- One table, `learned`: user, kind (`phrase` or `word`), text, category, whether the word is ambiguous, and when it was
  learned. **One row per different text**, with a unique index: loading the same again updates the row, it does not add one.
- The text is stored normalised: lower case, without accents or punctuation.
- **What says nothing alone is not learned as a word:** linking words ("con", "de", "para"), numbers and words of one or
  two letters.
- **Word combinations are never stored:** only the whole detail and its loose words, up to 8 per expense.
- When a word gets a second category it is marked as ambiguous and is no longer used alone. The mark goes away if he makes
  the app forget it.
- The search is exact, first the phrase and then its words, never by similarity nor walking the whole table. If its words
  point to different categories, the app asks.
- The phone keeps a copy to work without connection, and asks the server only for what changed since the last time.

## Consequences
- The size grows with the different words he uses, which level off, and not with the number of expenses.
- A test loads 90,000 rows and fails if reading a phrase stops being immediate.
- It does not understand synonyms or misspelled words: it asks once and learns them.
- If one day it is not enough, the table can be rebuilt from the expenses, which keep their phrase and their category.
