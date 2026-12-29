import { publicCopy } from '@/lib/public-copy';

/**
 * Search is a plain GET form (§17). It submits without JavaScript, the query lives in the URL and
 * the result page can be bookmarked or shared.
 */
export function SearchForm({ query, term }: { query: string; term: string | null }) {
  return (
    <form className="search-form" action="/search" method="get" role="search">
      <label className="search-form__label" htmlFor="search-q">
        {publicCopy.search.fieldLabel}
      </label>
      <div className="search-form__row">
        <input
          id="search-q"
          className="search-form__input"
          type="search"
          name="q"
          defaultValue={query}
          placeholder={publicCopy.search.placeholder}
          autoComplete="off"
          minLength={2}
          maxLength={120}
        />
        {term ? <input type="hidden" name="term" value={term} /> : null}
        <button className="search-form__submit" type="submit">
          {publicCopy.search.submit}
        </button>
      </div>
    </form>
  );
}
