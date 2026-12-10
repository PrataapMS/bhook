import { tasteProfile } from "../shared/taste";
import { Results } from "./components/Results";
import { ResultsSkeleton } from "./components/ResultsSkeleton";
import { SearchForm } from "./components/SearchForm";
import { VisitHistory } from "./components/VisitHistory";
import { VisitPrompt } from "./components/VisitPrompt";
import { useAnalyses } from "./hooks/useAnalyses";
import { useCriteria } from "./hooks/useCriteria";
import { useHealth } from "./hooks/useHealth";
import { useMenus } from "./hooks/useMenus";
import { useRun } from "./hooks/useRun";
import { useSearch } from "./hooks/useSearch";
import { useVisits } from "./hooks/useVisits";

/** How many of the top places get their reviews read without being asked. */
const AUTO_SUMMARISE = 3;

export function App() {
  const run = useRun();
  const { health, activeModel, chooseModel } = useHealth();
  const criteria = useCriteria();
  const visits = useVisits();
  const results = useSearch({ run, criteria, taste: tasteProfile(visits.visits) });
  const analyses = useAnalyses({ run, model: activeModel, onSentiment: results.applySentiment });
  const menus = useMenus({ run, model: activeModel });

  async function search() {
    const response = await results.search();
    if (!response) return;
    analyses.reset();
    menus.reset();
    response.results
      .slice(0, AUTO_SUMMARISE)
      .filter((place) => place.reviews.length)
      .forEach(analyses.summarise);
  }

  // Three screens, in the order they appear: the form, the wait, then the places.
  if (results.searching && !results.result) {
    return <ResultsSkeleton count={AUTO_SUMMARISE} onCancel={results.changeSearch} />;
  }

  if (!results.result) {
    return (
      <SearchForm
        criteria={criteria}
        searching={results.searching}
        error={results.error}
        onSearch={search}
        prompt={visits.asked && <VisitPrompt visit={visits.asked} onAnswer={visits.answer} onDismiss={visits.dismiss} />}
        history={<VisitHistory visits={visits.visits} onClear={visits.clear} />}
      />
    );
  }

  return (
    <Results
      result={results.result}
      places={results.places}
      dish={criteria.dish}
      radiusKm={criteria.radiusKm}
      health={health}
      activeModel={activeModel}
      canRerank={!analyses.anyLoading && analyses.anyDone && results.orderChanged}
      analysisFor={analyses.stateFor}
      menuFor={menus.stateFor}
      onChangeSearch={results.changeSearch}
      onRerank={results.reorder}
      onAnalyze={analyses.summarise}
      onMenu={menus.lookupMenu}
      onDirections={(place) => visits.record(place, criteria.dish, criteria.budget)}
      onChooseModel={chooseModel}
    />
  );
}
