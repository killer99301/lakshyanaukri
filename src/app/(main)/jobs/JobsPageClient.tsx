"use client";

import React, { useState, useMemo, useRef, useCallback, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { X, SlidersHorizontal, AlertCircle, RefreshCw } from "lucide-react";
import { Container } from "@/components/ui/Container";
import { Button } from "@/components/ui/Button";
import { JobsHero } from "@/components/jobs/JobsHero";
import { JobFiltersSidebar } from "@/components/jobs/JobFiltersSidebar";
import { JobsToolbar } from "@/components/jobs/JobsToolbar";
import { MarketplaceJobCard } from "@/components/jobs/MarketplaceJobCard";
import { JobsRightSidebar, SIDEBAR_ORGANIZATIONS, type QuickLinkKind } from "@/components/jobs/JobsRightSidebar";
import { JobsPagination } from "@/components/jobs/JobsPagination";
import { EligibilityPromo } from "@/components/jobs/EligibilityPromo";
import { searchOpportunities, closestJobs as closestTo, nationwideAlongside, readSearch, searchSuggestion, shownPlace, findJobs, textSearch, getDefaultFilterState, jobsUrlState, inGovScope, GOV_SCOPE_LABELS, SortOption, type GovScope } from "@/lib/filters";
import { JOBS_PER_PAGE, jobsPageHref } from "@/lib/jobs-pages";
import { ALL_INDIA_JOBS, ALL_STATES, isAllStates } from "@/lib/places";
import type { Opportunity, FilterState } from "@/types";
import { PageReveal } from "@/components/common/motion/PageReveal";
import { AmbientBackground } from "@/components/common/motion/AmbientBackground";
import { useIndiaNow } from "@/lib/india-today";

const ITEMS_PER_PAGE = JOBS_PER_PAGE;
/** How many All India jobs are listed under a state's own; the rest are one click away. */
const NATIONWIDE_SHOWN = 5;

/** ?page=3 → 3. No ?page, or anything that is not a whole number from 1 up, is null. */
function pageFromParams(params: { get(name: string): string | null }): number | null {
  const raw = params.get("page") ?? "";
  const n = Number(raw);
  return /^\d{1,4}$/.test(raw) && n >= 1 ? n : null;
}

// SEO-1: set as a page-number link is followed, so the next page of the list opens at its results rather than at
// the search box at the top. Read once by the page that opens.
let scrollToResultsOnArrival = false;

interface JobsPageClientProps {
  opportunities: Opportunity[];
  /** SEO-1: the list page this address shows: 1 on /jobs, n on /jobs/page/n. */
  basePage?: number;
}

/** The address's search parameters, or none (the page as drawn in advance, before the browser runs). */
type UrlParams = { get(name: string): string | null; toString(): string };

function JobsPageContent({ opportunities, searchParams, basePage = 1 }: JobsPageClientProps & { searchParams: UrlParams }) {
  const initialQuery = searchParams.get("q") || "";

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [selectedLocation, setSelectedLocation] = useState(() => jobsUrlState(searchParams).location);
  const [sortBy, setSortBy] = useState<SortOption>("latest");
  const [viewMode, setViewMode] = useState<"compact-list" | "card-grid">("compact-list");
  // The page number lives in the address (?page=2), not in memory, so the
  // browser's Back button returns to the page the visitor was on, including
  // after opening a job and coming back.
  const resultsTopRef = useRef<HTMLDivElement>(null);
  const pageInAddress = pageFromParams(searchParams);
  const setCurrentPage = useCallback((page: number, how: "push" | "replace" = "replace") => {
    const params = new URLSearchParams(window.location.search);
    if (page <= 1) params.delete("page");
    else params.set("page", String(page));
    const query = params.toString();
    const url = `${window.location.pathname}${query ? `?${query}` : ""}`;
    if (url === `${window.location.pathname}${window.location.search}`) return;
    // The native history calls keep Next's router in step without asking the server again.
    if (how === "push") window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }, []);
  // A click on the page numbers: a new history entry, and back to the top of the results.
  // The scroll waits until the new page of results is on screen: scrolling
  // first is undone when the list changes height underneath it.
  const scrollAfterRender = useRef(false);
  const scrollToResults = useCallback(() => {
    const top = resultsTopRef.current;
    if (top) window.scrollTo({ top: Math.max(0, top.getBoundingClientRect().top + window.scrollY - 88) });
  }, []);
  const goToPage = (page: number) => {
    scrollAfterRender.current = true;
    setCurrentPage(page, "push");
  };
  useEffect(() => {
    if (!scrollAfterRender.current) return;
    scrollAfterRender.current = false;
    scrollToResults();
  }, [pageInAddress, scrollToResults]);
  // A page-number link was followed to this page (/jobs/page/n): show its results, as a button click does.
  useEffect(() => {
    if (!scrollToResultsOnArrival) return;
    scrollToResultsOnArrival = false;
    scrollToResults();
  }, [basePage, scrollToResults]);
  const [bookmarkedIds, setBookmarkedIds] = useState<string[]>([]);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  // Filter State. Links elsewhere on the site open this page with a category
  // or qualification already chosen.
  const initialFilterState = getDefaultFilterState();
  const [filters, setFilters] = useState<FilterState>(() => jobsUrlState(searchParams).filters);
  // Set by links such as "Central Govt" on the home page; cleared from the notice above the results.
  const [govScope, setGovScope] = useState<GovScope | null>(() => jobsUrlState(searchParams).govScope);
  const scopedJobs = useMemo(() => opportunities.filter((opp) => inGovScope(opp, govScope)), [opportunities, govScope]);

  // Only suggest searches that currently lead somewhere.
  const popularTerms = useMemo(
    () =>
      ["SSC CGL", "SSC CHSL", "BPSC", "UPSC", "Banking", "Railway", "12th Pass", "Graduate", "Teaching", "Defence"]
        .filter((term) => findJobs(opportunities, term).length > 0)
        .slice(0, 7),
    [opportunities],
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCurrentPage(1);
  };

  const handlePopularChipClick = (term: string) => {
    setSearchQuery(term);
    setCurrentPage(1);
  };

  const handleResetFilters = () => {
    setFilters(initialFilterState);
    setGovScope(null);
    setSearchQuery("");
    setSelectedLocation(ALL_STATES);
    setCurrentPage(1);
  };

  const handleToggleBookmark = (id: string) => {
    setBookmarkedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  // The place shown: the one the search names ("Bihar Jobs"), else the one picked. Picking another place takes the
  // named one out of the search box, so the two never disagree.
  const place = shownPlace(searchQuery, selectedLocation, scopedJobs);
  const showPlace = (next: string) => {
    const intent = readSearch(searchQuery, scopedJobs);
    if (intent.place) setSearchQuery(intent.words || intent.qualification ? intent.withoutPlace : "");
    setSelectedLocation(next);
    setCurrentPage(1);
  };

  // "Jobs by Category / State / Qualification" take the visitor to the control
  // where that choice is made, rather than picking one for them.
  const handleQuickLink = (kind: QuickLinkKind) => {
    if (kind === "state") {
      window.scrollTo({ top: 0, behavior: "smooth" });
      // Opened after this click has finished, or the popover's outside-click handler closes it again.
      window.setTimeout(() => {
        const trigger = document.querySelector<HTMLButtonElement>("[data-location-trigger]");
        if (trigger && trigger.getAttribute("aria-expanded") !== "true") trigger.click();
      }, 350);
      return;
    }

    const reveal = () => {
      const section = Array.from(document.querySelectorAll<HTMLElement>(`[data-filter-section="${kind}"]`))
        .find((el) => el.offsetParent !== null);
      if (!section) return;
      // A collapsed section has no options showing; its header button expands it.
      if (!section.querySelector("label")) section.querySelector("button")?.click();
      section.scrollIntoView({ behavior: "smooth", block: "center" });
      section.classList.add("ring-2", "ring-[#EA580C]", "ring-offset-4");
      window.setTimeout(() => section.classList.remove("ring-2", "ring-[#EA580C]", "ring-offset-4"), 1800);
    };

    // The filter panel is a drawer below the lg breakpoint.
    if (window.matchMedia("(min-width: 1024px)").matches) {
      reveal();
    } else {
      setIsMobileFilterOpen(true);
      window.setTimeout(reveal, 150);
    }
  };

  // Organisations are listed only while they have a job to show.
  const sidebarOrganizations = useMemo(
    () => SIDEBAR_ORGANIZATIONS.filter((org) => textSearch(opportunities, org.name).length > 0).slice(0, 5),
    [opportunities],
  );

  // Canonical Dynamic Filtering & Sorting Logic via searchOpportunities (today in India: the page's date while hydrating).
  const now = useIndiaNow();
  const filteredJobs = useMemo(() => {
    return searchOpportunities(
      scopedJobs,
      searchQuery,
      selectedLocation,
      filters,
      sortBy,
      now
    );
  }, [scopedJobs, searchQuery, selectedLocation, filters, sortBy, now]);

  // Nothing matched every word: offer the jobs that match most of them
  // (still within the place, qualification and filters asked for) rather than a dead end.
  const closestJobs = useMemo(() => {
    if (filteredJobs.length > 0 || !searchQuery.trim()) return [];
    return closestTo(scopedJobs, searchQuery, selectedLocation, filters, sortBy, now);
  }, [scopedJobs, filteredJobs, searchQuery, selectedLocation, filters, sortBy, now]);
  const showingClosest = closestJobs.length > 0;
  // No full match: the query as the site's own jobs spell it, when that finds something ("Did you mean …").
  const suggestion = useMemo(
    () => (filteredJobs.length === 0 && searchQuery.trim() ? searchSuggestion(scopedJobs, searchQuery) : null),
    [filteredJobs, searchQuery, scopedJobs],
  );
  const didYouMean = suggestion ? (
    <span data-search-suggestion>
      {" "}Did you mean{" "}
      <button type="button" onClick={() => handlePopularChipClick(suggestion)} className="font-extrabold text-[#EA580C] hover:underline cursor-pointer">
        {suggestion}
      </button>
      ?
    </span>
  ) : null;
  const shownJobs = showingClosest ? closestJobs : filteredJobs;
  // One state shown: nationwide jobs for the same search are listed apart, and never counted as the state's.
  const nationwideJobs = useMemo(
    () => nationwideAlongside(scopedJobs, searchQuery, selectedLocation, filters, sortBy, now),
    [scopedJobs, searchQuery, selectedLocation, filters, sortBy, now],
  );
  const onePlace = place !== ALL_STATES && place !== ALL_INDIA_JOBS;

  // SEO-1: the full list (no search, filter, place, body or other order) is the one whose pages have addresses,
  // /jobs and /jobs/page/n, in the same order. A search or filter's own pages stay in the browser (?page=n).
  const isFullList =
    !searchQuery.trim() && isAllStates(selectedLocation) && !govScope && sortBy === "latest" &&
    Object.values(filters).every((v) => (Array.isArray(v) ? v.length === 0 : !v));
  // ?page=n wins (a search's page, or an older /jobs?page=n link); otherwise the address's own page on the full
  // list, and the first page of any search or filter chosen here.
  const requestedPage = pageInAddress ?? (isFullList ? basePage : 1);

  // Dynamic Pagination Calculation
  const totalPages = Math.ceil(shownJobs.length / ITEMS_PER_PAGE);
  // An address asking for a page past the end shows the last page there is.
  const currentPage = Math.min(requestedPage, Math.max(totalPages, 1));

  const paginatedJobs = useMemo(() => {
    const start = (currentPage - 1) * ITEMS_PER_PAGE;
    return shownJobs.slice(start, start + ITEMS_PER_PAGE);
  }, [shownJobs, currentPage]);

  return (
    <div className="min-h-screen bg-[#F8FAFC] pb-16 relative">
      <AmbientBackground />
      <PageReveal className="relative z-10 space-y-6">
        {/* 1. HERO SEARCH & FILTERS HEADER BAR */}
        <JobsHero
          searchQuery={searchQuery}
          setSearchQuery={(q) => {
            setSearchQuery(q);
            setCurrentPage(1);
          }}
          selectedLocation={place}
          setSelectedLocation={showPlace}
          handleSearchSubmit={handleSearchSubmit}
          handlePopularChipClick={handlePopularChipClick}
          popularTerms={popularTerms}
        />

        {/* The way in to the eligibility finder, above the results. */}
        <Container>
          <EligibilityPromo />
        </Container>

        {/* 2. THREE-COLUMN MARKETPLACE RESULTS AREA */}
        <Container>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT: STICKY FILTER SIDEBAR (Desktop lg:col-span-3) */}
            <div className="hidden lg:block lg:col-span-3 sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto scrollbar-none">
              <JobFiltersSidebar
                filters={filters}
                setFilters={(action) => {
                  setFilters(action);
                  setCurrentPage(1);
                }}
                handleResetFilters={handleResetFilters}
                allJobs={scopedJobs}
                location={place}
                onLocationChange={showPlace}
              />
            </div>

            {/* CENTER: RESULTS & TOOLBAR (lg:col-span-6 on desktop) */}
            <div ref={resultsTopRef} className="lg:col-span-6 space-y-4">
              {/* Toolbar: Results Count, Sort & View Switcher */}
              <JobsToolbar
                totalCount={shownJobs.length}
                sortBy={sortBy}
                setSortBy={(sort) => {
                  setSortBy(sort as SortOption);
                  setCurrentPage(1);
                }}
                viewMode={viewMode}
                setViewMode={setViewMode}
                onOpenMobileFilters={() => setIsMobileFilterOpen(true)}
              />

              {govScope && (
                <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-2xl px-4 py-2.5 text-xs text-[#475569] flex items-center justify-between gap-3">
                  <span>
                    Showing <span className="font-extrabold text-[#0F172A]">{GOV_SCOPE_LABELS[govScope]}</span> jobs only.
                  </span>
                  <button
                    type="button"
                    onClick={() => { setGovScope(null); setCurrentPage(1); }}
                    className="font-extrabold text-[#EA580C] hover:underline cursor-pointer shrink-0"
                  >
                    Show all jobs
                  </button>
                </div>
              )}

              {showingClosest && (
                <div className="bg-[#FFF7ED] border border-[#FED7AA] rounded-2xl px-4 py-3 text-xs text-[#475569]">
                  <span className="font-extrabold text-[#0F172A]">No exact match for “{searchQuery.trim()}”.</span>{" "}
                  Showing the closest {closestJobs.length === 1 ? "result" : "results"} instead.
                  {didYouMean}
                </div>
              )}

              {/* Results Grid / List */}
              {paginatedJobs.length > 0 ? (
                <div
                  className={
                    viewMode === "card-grid"
                      ? "grid grid-cols-1 sm:grid-cols-2 gap-3.5"
                      : "space-y-3.5"
                  }
                >
                  {paginatedJobs.map((job) => (
                    <MarketplaceJobCard
                      key={job.id}
                      job={job}
                      isBookmarked={bookmarkedIds.includes(job.id)}
                      onToggleBookmark={handleToggleBookmark}
                    />
                  ))}
                </div>
              ) : (
                /* No Results Fallback State */
                <div className="bg-white border border-[#FED7AA] rounded-2xl p-8 text-center space-y-3 shadow-2xs">
                  <div className="h-12 w-12 mx-auto rounded-full bg-[#FFF7ED] border border-[#FED7AA] flex items-center justify-center text-[#EA580C]">
                    <AlertCircle className="h-6 w-6" />
                  </div>
                  <div className="space-y-1 max-w-sm mx-auto">
                    <h3 className="text-base font-extrabold text-[#0F172A]">
                      {onePlace ? `No ${place} jobs found` : "No Jobs Found Matching Your Criteria"}
                    </h3>
                    <p className="text-xs text-[#475569]">
                      {onePlace && nationwideJobs.length > 0
                        ? `Nothing for ${place} matches this search right now. All India jobs are listed below.`
                        : "Try adjusting your filters, searching for alternate keywords, or clearing your active filters."}
                      {didYouMean}
                    </p>
                  </div>
                  <Button
                    onClick={handleResetFilters}
                    variant="outline"
                    size="sm"
                    className="font-bold text-xs border-[#FED7AA] text-[#EA580C] hover:bg-[#FFF7ED] gap-1.5 cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    <span>Reset All Filters</span>
                  </Button>
                </div>
              )}

              {/* Dynamic Pagination Controls */}
              {shownJobs.length > 0 && (
                <JobsPagination
                  currentPage={currentPage}
                  totalPages={totalPages}
                  onPageChange={goToPage}
                  hrefFor={isFullList ? jobsPageHref : undefined}
                  onNavigate={() => { scrollToResultsOnArrival = true; }}
                />
              )}

              {onePlace && nationwideJobs.length > 0 && (
                <section data-nationwide-jobs aria-labelledby="nationwide-jobs-heading" className="space-y-3.5 pt-4 border-t border-slate-200">
                  <div>
                    <h2 id="nationwide-jobs-heading" className="text-base font-extrabold text-[#0F172A]">
                      All India jobs ({nationwideJobs.length})
                    </h2>
                    <p className="text-xs text-[#475569]">
                      Nationwide recruitments, not {place} jobs. Check each notice for who can apply.
                    </p>
                  </div>
                  <div className={viewMode === "card-grid" ? "grid grid-cols-1 sm:grid-cols-2 gap-3.5" : "space-y-3.5"}>
                    {nationwideJobs.slice(0, NATIONWIDE_SHOWN).map((job) => (
                      <MarketplaceJobCard
                        key={job.id}
                        job={job}
                        isBookmarked={bookmarkedIds.includes(job.id)}
                        onToggleBookmark={handleToggleBookmark}
                      />
                    ))}
                  </div>
                  {nationwideJobs.length > NATIONWIDE_SHOWN && (
                    <Button
                      onClick={() => { showPlace(ALL_INDIA_JOBS); scrollToResults(); }}
                      variant="outline"
                      size="sm"
                      className="font-bold text-xs border-[#FED7AA] text-[#C2410C] hover:bg-[#FFF7ED] cursor-pointer"
                    >
                      See all {nationwideJobs.length} All India jobs
                    </Button>
                  )}
                </section>
              )}
            </div>

            {/* RIGHT: SUPPORTING UTILITIES (Desktop lg:col-span-3) */}
            <div className="lg:col-span-3 space-y-4">
              <JobsRightSidebar onQuickLink={handleQuickLink} organizations={sidebarOrganizations} />
            </div>
          </div>
        </Container>
      </PageReveal>

      {/* 3. MOBILE FILTER SLIDE-OVER BOTTOM SHEET / DRAWER */}
      {isMobileFilterOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-xs">
          <div className="bg-white w-full max-h-[85vh] rounded-t-3xl p-5 overflow-y-auto space-y-4 shadow-2xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 sticky top-0 bg-white z-10">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[#EA580C]" />
                <h3 className="text-base font-bold text-[#0F172A]">Filter Jobs</h3>
              </div>
              <button
                onClick={() => setIsMobileFilterOpen(false)}
                className="h-8 w-8 rounded-full bg-slate-100 flex items-center justify-center text-slate-500 hover:text-[#0F172A] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <JobFiltersSidebar
              filters={filters}
              setFilters={(action) => {
                setFilters(action);
                setCurrentPage(1);
              }}
              handleResetFilters={handleResetFilters}
              allJobs={scopedJobs}
              location={place}
              onLocationChange={showPlace}
              className="border-none shadow-none p-0"
            />

            <div className="pt-2 sticky bottom-0 bg-white border-t border-slate-100">
              <Button
                onClick={() => setIsMobileFilterOpen(false)}
                variant="primary"
                size="md"
                className="w-full font-bold text-sm cursor-pointer"
              >
                Apply Filters ({shownJobs.length} Results)
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// The search box and filters start from the URL. Keying on it means a link to
// /jobs?q=… or /jobs?category=… clicked while already on this page applies too.
// The page number is left out of the key: turning the page must not reset the
// search box, filters, sort order or view the visitor has chosen.
function JobsPageForUrl({ opportunities, basePage }: JobsPageClientProps) {
  const searchParams = useSearchParams();
  const withoutPage = new URLSearchParams(searchParams.toString());
  withoutPage.delete("page");
  return <JobsPageContent key={withoutPage.toString()} opportunities={opportunities} searchParams={searchParams} basePage={basePage} />;
}

// The page is drawn in advance without its address's search parameters, so the part that reads them is filled in
// by the browser. Until then the visitor (and a search engine) gets the full, unfiltered list, not a loading line;
// a link with ?q=… or ?category=… applies as soon as the page runs.
const NO_PARAMS: UrlParams = new URLSearchParams();

export default function JobsPageClient({ opportunities, basePage = 1 }: JobsPageClientProps) {
  return (
    <Suspense fallback={<JobsPageContent opportunities={opportunities} searchParams={NO_PARAMS} basePage={basePage} />}>
      <JobsPageForUrl opportunities={opportunities} basePage={basePage} />
    </Suspense>
  );
}
