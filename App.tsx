import React, { useState, useCallback, useEffect, useRef } from 'react';
import Header from './components/Header';
import SettingsPage from './components/SettingsPage';
import Dashboard from './components/Dashboard';
import NewsTicker from './components/NewsTicker';
import * as redditService from './services/redditService';
import * as rssService from './services/rssService';
import { normalizeUrl, findLocalSemanticDuplicates, parseKeywordsWithScores, calculateArticleScore, extractSignificantKeywords, parseBlocklist, shouldBlockArticle } from './utils';
import type { PostedItem, RedditAuth, Flair, AutomationSettings, FetchedArticle, LogEntry, LogLevel, ScoreDetails } from './types';

// ==========================================
// Constants & Configuration
// ==========================================

const BUILT_IN_FEEDS = [
    "https://feeds.feedburner.com/ign/all",
    "https://www.gamespot.com/feeds/news/",
    "https://www.pcgamer.com/rss/",
];

const MAX_PENDING_ARTICLES = 50;
const FETCH_INTERVAL_MINUTES = 5;
const TOKEN_REFRESH_INTERVAL_MS = 24 * 60 * 60 * 1000; 

const defaultExcludeKeywords = [
    'deal', 'sale', 'discount', 'deals', 'sales', 'discounts',
    'sponsorship', 'giveaway', 'contest', 'free', 'bundle',
    'hardware', 'gpu', 'cpu', 'review', 'benchmark', 'driver', 'firmware', 'specs',
    'motherboard', 'ram', 'ssd', 'psu', 'case', 'cooler', 'chassis',
    'nvidia', 'amd', 'intel', 'ryzen', 'geforce', 'radeon', 'rtx', 'gtx',
    'monitor', 'keyboard', 'mouse', 'headset', 'controller', 'chair', 'desk',
    'laptop', 'notebook', 'steam deck', 'rog ally', 'handheld',
    'esports', 'recap', 'guide', 'walkthrough', 'best of',
].join('\n');

const defaultBlocklistKeywords = ['nsfw', 'porn', 'gamble', 'casino'].join('\n');

const App: React.FC = () => {
    
    // --- View State ---
    const [view, setView] = useState<'dashboard' | 'settings'>('dashboard');

    // --- Authentication ---
    const [redditAuth, setRedditAuth] = useState<RedditAuth | null>(null);

    // --- Automation Status ---
    const [isAutomationRunning, setIsAutomationRunning] = useState(false);
    const [isFetchingManually, setIsFetchingManually] = useState(false);
    const [automationStatus, setAutomationStatus] = useState('Idle');
    const [activityLog, setActivityLog] = useState<LogEntry[]>([]);
    const [secondsToNextFetch, setSecondsToNextFetch] = useState<number | null>(null);
    const [secondsToNextPost, setSecondsToNextPost] = useState<number | null>(null);

    // --- Settings ---
    const [automationSettings, setAutomationSettings] = useState<AutomationSettings>({
        targetSubreddit: '',
        checkInterval: 15,
        postLimit: 2,
        defaultFlairId: '',
        rssFeedUrls: '',
        includeKeywords: 'release date: 10\nannounced: 8\nupdate: 5\npatch: 5',
        excludeKeywords: defaultExcludeKeywords,
        blocklistKeywords: defaultBlocklistKeywords,
        sourceAuthorityScores: 'ign.com: 5\nkotaku.com: -5',
        minimumScore: 1,
        useProactiveDuplicateCheck: true,
        useAdaptiveLearning: true,
    });

    // --- Data ---
    const [postingHistory, setPostingHistory] = useState<PostedItem[]>([]);
    const [pendingArticles, setPendingArticles] = useState<FetchedArticle[]>([]);
    const [removedArticleUrls, setRemovedArticleUrls] = useState<Set<string>>(new Set());
    const [learnedBiases, setLearnedBiases] = useState<Map<string, number>>(new Map());

    // --- UI Cache ---
    const [flairCache, setFlairCache] = useState<Record<string, Flair[]>>({});
    const [isDetectingFlairs, setIsDetectingFlairs] = useState(false);
    const [flairError, setFlairError] = useState<string | null>(null);
    const [tickerHeadlines, setTickerHeadlines] = useState<FetchedArticle[]>([]);

    const isFetchingRef = useRef(false);
    const isPostingRef = useRef(false);

    const stateRef = useRef({
        settings: automationSettings,
        history: postingHistory,
        pending: pendingArticles,
        removed: removedArticleUrls,
        biases: learnedBiases,
        auth: redditAuth
    });

    useEffect(() => {
        stateRef.current = {
            settings: automationSettings,
            history: postingHistory,
            pending: pendingArticles,
            removed: removedArticleUrls,
            biases: learnedBiases,
            auth: redditAuth
        };
    }, [automationSettings, postingHistory, pendingArticles, removedArticleUrls, learnedBiases, redditAuth]);

    const logMessage = useCallback((message: string, level: LogLevel = 'INFO') => {
        const timestamp = new Date().toLocaleTimeString();
        setActivityLog(prev => [{ timestamp, message, level }, ...prev].slice(0, 100));
    }, []);

    const scoreAndFilterArticles = (
        articles: FetchedArticle[],
        settings: AutomationSettings
    ): FetchedArticle[] => {
        const inclusionMap = parseKeywordsWithScores(settings.includeKeywords, 1);
        const exclusionMap = parseKeywordsWithScores(settings.excludeKeywords, -10);
        const blockRules = parseBlocklist(settings.blocklistKeywords);
        const combinedScoredKeywords = new Map([...inclusionMap, ...exclusionMap]);
        const authorityMap = parseKeywordsWithScores(settings.sourceAuthorityScores, 0);

        return articles
            .filter(article => !shouldBlockArticle(article, blockRules))
            .map(article => {
                const scoreDetails = calculateArticleScore(article, combinedScoredKeywords, authorityMap, learnedBiases);
                return { article, score: scoreDetails.total };
            })
            .filter(item => item.score >= settings.minimumScore)
            .sort((a, b) => b.score - a.score)
            .map(item => item.article);
    };

    const fetchCycle = useCallback(async () => {
        if (isFetchingRef.current) {
            logMessage(`Fetch cycle skipped: A fetch is already actively in progress.`, 'INFO');
            return;
        }

        const { settings, history, removed, biases, pending } = stateRef.current;
        isFetchingRef.current = true;
        setAutomationStatus('Fetching...');
        logMessage(`Starting RSS news fetch...`);
        const customUrls = settings.rssFeedUrls;
        const allFeeds = [...BUILT_IN_FEEDS, ...(customUrls ? customUrls.split(/[\n,]/).map(u => u.trim()).filter(Boolean) : [])].join('\n');
        
        try {
            const { articles } = await rssService.fetchAndParseRssFeeds(allFeeds);
            logMessage(`Fetched ${articles.length} total articles from feeds.`);
            
            const historyUrls = new Set(history.map(h => normalizeUrl(h.url)));
            const pendingUrls = new Set((pending || []).map(p => normalizeUrl(p.link)));
            const historyTitles = new Set(history.map(h => h.title.toLowerCase().trim()));
            const pendingTitles = new Set((pending || []).map(p => p.title.toLowerCase().trim()));

            let newUnseen = articles.filter(a => {
                const normUrl = normalizeUrl(a.link);
                const titleLower = a.title.toLowerCase().trim();
                return (
                    !historyUrls.has(normUrl) && 
                    !pendingUrls.has(normUrl) && 
                    !removed.has(normUrl) &&
                    !historyTitles.has(titleLower) &&
                    !pendingTitles.has(titleLower)
                );
            });

            logMessage(`Duplicate check: filtered out ${articles.length - newUnseen.length} exact link/title matches. ${newUnseen.length} brand new articles found.`);

            // Apply Smart Duplicate Check if enabled
            if (settings.useProactiveDuplicateCheck) {
                const existingTitles = [
                    ...history.map(h => h.title),
                    ...(pending || []).map(p => p.title)
                ];
                if (existingTitles.length > 0) {
                    const semanticDuplicateIds = findLocalSemanticDuplicates(newUnseen, existingTitles, 0.5);
                    const semanticDupSet = new Set(semanticDuplicateIds);
                    const beforeCount = newUnseen.length;
                    newUnseen = newUnseen.filter(a => !semanticDupSet.has(a.id));
                    const duplicatesRemoved = beforeCount - newUnseen.length;
                    if (duplicatesRemoved > 0) {
                        logMessage(`Smart Duplicate Check filtered out ${duplicatesRemoved} semantically similar articles.`, 'INFO');
                    }
                }
            }

            const scoredList = newUnseen
                .map(article => {
                    const inclusionMap = parseKeywordsWithScores(settings.includeKeywords, 1);
                    const exclusionMap = parseKeywordsWithScores(settings.excludeKeywords, -10);
                    const blockRules = parseBlocklist(settings.blocklistKeywords);
                    const combinedScoredKeywords = new Map([...inclusionMap, ...exclusionMap]);
                    const authorityMap = parseKeywordsWithScores(settings.sourceAuthorityScores, 0);
                    
                    const blocked = shouldBlockArticle(article, blockRules);
                    if (blocked) return { article, score: -999, blocked: true };
                    const scoreDetails = calculateArticleScore(article, combinedScoredKeywords, authorityMap, biases);
                    return { article, score: scoreDetails.total, blocked: false };
                });
            
            const maxScore = scoredList.length > 0 ? Math.max(...scoredList.filter(item => !item.blocked).map(item => item.score)) : 0;
            logMessage(`Scoring complete. Configured minimum score is ${settings.minimumScore}. Highest found score was ${maxScore}.`, 'INFO');

            // Exclude hard-blocked articles completely so they do not litter the queue
            const blockRules = parseBlocklist(settings.blocklistKeywords);
            const nonBlocklisted = newUnseen.filter(article => !shouldBlockArticle(article, blockRules));
            logMessage(`Queue check: Excluded ${newUnseen.length - nonBlocklisted.length} hard-blocked articles.`);

            setPendingArticles(prev => {
                const merged = [...nonBlocklisted, ...prev];
                const unique = Array.from(new Map(merged.map(a => [normalizeUrl(a.link), a])).values()).slice(0, MAX_PENDING_ARTICLES);
                logMessage(`Queue updated. Total pending: ${unique.length}/${MAX_PENDING_ARTICLES}`);
                localStorage.setItem('pendingArticles', JSON.stringify(unique));
                return unique;
            });
            setTickerHeadlines(articles.slice(0, 10));
        } catch (e) {
            logMessage(`Fetch failed: ${e}`, 'ERROR');
        } finally {
            isFetchingRef.current = false;
        }
        setAutomationStatus('Running (Waiting)');
    }, [logMessage]);

    const postCycle = useCallback(async () => {
        if (isPostingRef.current) {
            logMessage(`Post cycle skipped: A posting action is already in progress.`, 'INFO');
            return;
        }

        const { auth, pending, settings, history, biases } = stateRef.current;
        if (!auth?.token) return;
        if (pending.length === 0) {
            logMessage(`Post cycle triggered, but no articles pending in queue.`, 'INFO');
            return;
        }

        isPostingRef.current = true;
        try {
            const inclusionMap = parseKeywordsWithScores(settings.includeKeywords, 1);
            const exclusionMap = parseKeywordsWithScores(settings.excludeKeywords, -10);
            const blockRules = parseBlocklist(settings.blocklistKeywords);
            const combinedScoredKeywords = new Map([...inclusionMap, ...exclusionMap]);
            const authorityMap = parseKeywordsWithScores(settings.sourceAuthorityScores, 0);

            // Find all eligible articles from the queue
            const eligible = pending
                .map(article => {
                    const blocked = shouldBlockArticle(article, blockRules);
                    const scoreDetails = calculateArticleScore(article, combinedScoredKeywords, authorityMap, biases);
                    return { article, score: scoreDetails.total, blocked };
                })
                .filter(item => !item.blocked && item.score >= settings.minimumScore)
                .sort((a, b) => b.score - a.score);

            if (eligible.length === 0) {
                logMessage(`Post cycle skipped: No articles in the queue met the minimum relevance score of ${settings.minimumScore}.`, 'WARN');
                return;
            }

            const limit = Math.max(1, settings.postLimit || 1);
            const itemsToPost = eligible.slice(0, limit);
            logMessage(`Post cycle initiated: found ${eligible.length} eligible articles. Will post up to ${limit} (limit per cycle).`, 'INFO');

            for (let i = 0; i < itemsToPost.length; i++) {
                const currentItem = itemsToPost[i];
                const article = currentItem.article;

                logMessage(`Posting [${i + 1}/${itemsToPost.length}]: "${article.title}" (Score: ${currentItem.score}) to r/${settings.targetSubreddit || 'Not Set'}`);
                try {
                    const result = await redditService.submitPost(
                        auth.token,
                        settings.targetSubreddit,
                        article.title,
                        article.link,
                        settings.defaultFlairId
                    );

                    const newPosted = {
                        id: article.id,
                        title: article.title,
                        url: article.link,
                        postedUrl: result.url,
                        postedAt: Date.now(),
                        score: currentItem.score
                    };

                    setPostingHistory(prev => {
                        const next = [newPosted, ...prev];
                        localStorage.setItem('postingHistory', JSON.stringify(next));
                        return next;
                    });

                    setPendingArticles(prev => {
                        const next = prev.filter(a => normalizeUrl(a.link) !== normalizeUrl(article.link));
                        localStorage.setItem('pendingArticles', JSON.stringify(next));
                        return next;
                    });

                    logMessage(`Posted successfully [${i + 1}/${itemsToPost.length}]: ${article.title} (Score: ${currentItem.score})`, 'SUCCESS');
                    
                    // If there are more articles to post, wait 3 seconds to avoid triggers/limits
                    if (i < itemsToPost.length - 1) {
                        await new Promise(resolve => setTimeout(resolve, 3000));
                    }
                } catch (err) {
                    logMessage(`Post failed [${i + 1}/${itemsToPost.length}]: ${err}`, 'ERROR');
                }
            }
        } finally {
            isPostingRef.current = false;
        }
    }, [logMessage]);

    useEffect(() => {
        const load = (key: string, setter: Function, parser: Function = JSON.parse) => {
            const val = localStorage.getItem(key);
            if (val) setter(parser(val));
        };
        load('postingHistory', setPostingHistory);
        load('pendingArticles', setPendingArticles);
        load('removedArticleUrls', (v: any) => setRemovedArticleUrls(new Set(v)));
        load('learnedBiases', (v: any) => setLearnedBiases(new Map(v)));
        load('automationSettings', (v: any) => setAutomationSettings(prev => ({ ...prev, ...v })));
        load('redditAuth', setRedditAuth);
    }, []);

    useEffect(() => {
        let clockInterval: number | null = null;
        if (isAutomationRunning) {
            // Trigger immediately when bot is started
            fetchCycle().then(() => postCycle());
            setSecondsToNextFetch(300); // 5 minutes
            setSecondsToNextPost(automationSettings.checkInterval * 60);

            clockInterval = window.setInterval(() => {
                setSecondsToNextFetch(prev => {
                    if (prev === null) return 300;
                    if (prev <= 1) {
                        fetchCycle();
                        return 300;
                    }
                    return prev - 1;
                });

                setSecondsToNextPost(prev => {
                    const maxSec = automationSettings.checkInterval * 60;
                    if (prev === null) return maxSec;
                    if (prev <= 1) {
                        postCycle();
                        return maxSec;
                    }
                    return prev - 1;
                });
            }, 1000);
        } else {
            setSecondsToNextFetch(null);
            setSecondsToNextPost(null);
        }
        return () => { if (clockInterval) clearInterval(clockInterval); };
    }, [isAutomationRunning, automationSettings.checkInterval, fetchCycle, postCycle]);

    useEffect(() => {
        let refreshTimer: number | null = null;
        if (redditAuth?.username && redditAuth?.password) {
            refreshTimer = window.setInterval(async () => {
                try {
                    const token = await redditService.loginWithPasswordGrant(redditAuth.clientId, redditAuth.clientSecret, redditAuth.username, redditAuth.password!);
                    setRedditAuth(prev => ({ ...prev!, token }));
                } catch (e) { logMessage('Daily refresh failed', 'ERROR'); }
            }, TOKEN_REFRESH_INTERVAL_MS);
        }
        return () => { if (refreshTimer) clearInterval(refreshTimer); };
    }, [redditAuth, logMessage]);

    const handleLogin = async (creds: Omit<RedditAuth, 'token'>) => {
        const token = await redditService.loginWithPasswordGrant(creds.clientId, creds.clientSecret, creds.username, creds.password!);
        const auth = { ...creds, token };
        setRedditAuth(auth);
        localStorage.setItem('redditAuth', JSON.stringify(auth));
        logMessage(`Authenticated u/${creds.username}`, 'SUCCESS');
    };

    const handleRemoveFromQueue = (id: string) => {
        const article = pendingArticles.find(a => a.id === id);
        if (article && automationSettings.useAdaptiveLearning) {
            const keywords = extractSignificantKeywords(article.title);
            const newBiases = new Map(learnedBiases);
            keywords.forEach(word => newBiases.set(word, (newBiases.get(word) || 0) - 1));
            setLearnedBiases(newBiases);
            localStorage.setItem('learnedBiases', JSON.stringify(Array.from(newBiases.entries())));
        }
        setRemovedArticleUrls(prev => {
            const next = new Set(prev).add(article ? normalizeUrl(article.link) : id);
            localStorage.setItem('removedArticleUrls', JSON.stringify(Array.from(next)));
            return next;
        });
        setPendingArticles(prev => prev.filter(a => a.id !== id));
    };

    return (
        <div className="min-h-screen flex flex-col pb-12" style={{ backgroundColor: 'var(--color-background)' }}>
            <Header onNavigate={setView} currentView={view} />
            <main className="container mx-auto px-4 mt-8 flex-grow">
                {view === 'dashboard' ? (
                    <>
                        <NewsTicker headlines={tickerHeadlines} />
                        <Dashboard
                            isRunning={isAutomationRunning}
                            status={automationStatus}
                            logs={activityLog}
                            targetSubreddit={automationSettings.targetSubreddit}
                            onToggleAutomation={() => setIsAutomationRunning(!isAutomationRunning)}
                            isAuthenticated={!!redditAuth?.token}
                            pendingArticles={pendingArticles}
                            onManualFetch={() => {
                                setIsFetchingManually(true);
                                fetchCycle().finally(() => setIsFetchingManually(false));
                            }}
                            isFetching={isFetchingManually}
                            postingHistory={postingHistory}
                            onRemoveArticleFromQueue={handleRemoveFromQueue}
                            secondsToNextFetch={secondsToNextFetch}
                            secondsToNextPost={secondsToNextPost}
                            automationSettings={automationSettings}
                            learnedBiases={learnedBiases}
                        />
                    </>
                ) : (
                    <SettingsPage
                        redditAuth={redditAuth}
                        onLogin={handleLogin}
                        onLogout={() => { setRedditAuth(null); localStorage.removeItem('redditAuth'); }}
                        onNavigate={() => setView('dashboard')}
                        automationSettings={automationSettings}
                        onSaveSettings={(s) => { setAutomationSettings(s); localStorage.setItem('automationSettings', JSON.stringify(s)); }}
                        onDetectFlairs={async (sub) => {
                            if (!redditAuth?.token) return;
                            setIsDetectingFlairs(true);
                            setFlairError(null);
                            try {
                                const cleanSub = sub.trim().replace(/^r\//i, '').replace(/\/$/, '').toLowerCase();
                                const flairs = await redditService.getLinkFlairs(redditAuth.token, cleanSub);
                                setFlairCache(prev => ({ ...prev, [cleanSub]: flairs }));
                            } catch (err) {
                                setFlairError(err instanceof Error ? err.message : String(err));
                            } finally {
                                setIsDetectingFlairs(false);
                            }
                        }}
                        flairCache={flairCache}
                        isDetectingFlairs={isDetectingFlairs}
                        flairError={flairError}
                        learnedBiasCount={learnedBiases.size}
                        onResetLearnedData={() => setLearnedBiases(new Map())}
                        onResetApp={() => { localStorage.clear(); window.location.reload(); }}
                    />
                )}
            </main>
        </div>
    );
};

export default App;