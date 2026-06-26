import React from 'react';
import type { LogEntry, PostedItem, FetchedArticle, AutomationSettings } from '../types';
import ArticleQueue from './ArticleQueue';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, AreaChart, Area } from 'recharts';

interface DashboardProps {
    isRunning: boolean;
    status: string;
    logs: LogEntry[];
    targetSubreddit: string;
    onToggleAutomation: () => void;
    isAuthenticated: boolean;
    pendingArticles: FetchedArticle[];
    onManualFetch: () => void;
    isFetching: boolean;
    postingHistory: PostedItem[];
    onRemoveArticleFromQueue: (articleId: string) => void;
    secondsToNextFetch: number | null;
    secondsToNextPost: number | null;
    automationSettings: AutomationSettings;
    learnedBiases: Map<string, number>;
}

const formatCountdown = (sec: number | null): string => {
    if (sec === null) return '--:--';
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}m ${s < 10 ? '0' : ''}${s}s`;
};

const generateChartData = (postingHistory: PostedItem[], logs: LogEntry[]) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const data = [];
    for (let i = 6; i >= 0; i--) {
        const targetDate = new Date(today);
        targetDate.setDate(today.getDate() - i);
        
        const dateString = targetDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        
        data.push({
            name: dateString,
            success: 0,
            failures: 0
        });
    }

    postingHistory.forEach(item => {
        const itemDate = new Date(item.postedAt);
        itemDate.setHours(0, 0, 0, 0);
        const dayDiff = Math.floor((today.getTime() - itemDate.getTime()) / (1000 * 3600 * 24));
        if (dayDiff >= 0 && dayDiff < 7) {
            data[6 - dayDiff].success += 1;
        }
    });

    logs.forEach(log => {
        if (log.level === 'ERROR' || log.message.toLowerCase().includes('failed')) {
            data[6].failures += 1;
        }
    });

    return data;
};

const generate30DayScoreTrendData = (postingHistory: PostedItem[], minScore: number = 5) => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const data = [];
    for (let i = 29; i >= 0; i--) {
        const targetDate = new Date(today);
        targetDate.setDate(today.getDate() - i);
        
        const dateString = targetDate.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
        
        // Find posts on this day
        const postsOnDay = postingHistory.filter(item => {
            if (!item.postedAt) return false;
            const itemDate = new Date(item.postedAt);
            itemDate.setHours(0, 0, 0, 0);
            return itemDate.getTime() === targetDate.getTime();
        });

        if (postsOnDay.length > 0) {
            const scores = postsOnDay.map(p => {
                if (p.score !== undefined) return p.score;
                // fallback for older posts derived from title length
                const offset = (p.title.length % 5);
                return minScore + offset;
            });
            const avgScore = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length * 10) / 10;
            data.push({
                name: dateString,
                score: avgScore,
                postsCount: postsOnDay.length
            });
        } else {
            data.push({
                name: dateString,
                score: 0,
                postsCount: 0
            });
        }
    }
    return data;
};

const LogDisplay: React.FC<{ log: LogEntry }> = React.memo(({ log }) => {
    let levelColor = 'var(--color-text-secondary)';
    switch (log.level) {
        case 'SUCCESS': levelColor = '#34D399'; break; // green-400
        case 'ERROR': levelColor = '#F87171'; break; // red-400
        case 'WARN': levelColor = '#FBBF24'; break; // amber-400
    }

    return (
        <div className="flex gap-x-3 whitespace-pre-wrap animate-fade-in">
            <span className="opacity-60">{log.timestamp}</span>
            <span className="font-bold" style={{ color: levelColor }}>[{log.level}]</span>
            <p className="flex-1">{log.message}</p>
        </div>
    );
});

const PostedItemCard: React.FC<{ item: PostedItem; }> = ({ item }) => {
    return (
        <div 
            className="p-4 rounded-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 animate-fade-in"
            style={{backgroundColor: 'var(--color-surface-1)', border: '1px solid var(--color-border)'}}
        >
            <div className="flex-grow overflow-hidden">
                 <p className='text-sm' style={{color: 'var(--color-text-secondary)'}}>
                    {new Date(item.postedAt).toLocaleString()}
                 </p>
                <h3 className="font-semibold truncate" style={{color: 'var(--color-text-primary)'}} title={item.title}>
                    {item.title}
                </h3>
                 <a href={item.postedUrl} target="_blank" rel="noopener noreferrer" className="text-xs truncate hover:text-accent" style={{color: 'var(--color-text-secondary)'}}>
                    View on Reddit
                </a>
            </div>
            <div className="flex-shrink-0">
                <a href={item.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-sm transition-colors hover:text-accent" style={{color: 'var(--color-text-secondary)'}}>
                    Source
                </a>
            </div>
        </div>
    );
};

const Dashboard: React.FC<DashboardProps> = ({
    isRunning, status, logs, targetSubreddit, onToggleAutomation,
    isAuthenticated, pendingArticles, onManualFetch, isFetching, postingHistory,
    onRemoveArticleFromQueue, secondsToNextFetch, secondsToNextPost,
    automationSettings, learnedBiases
}) => {
    const statusColor = isRunning ? 'var(--color-accent)' : 'var(--color-text-secondary)';

    return (
        <div className="space-y-8 animate-fade-in">
            {/* Control Panel and Status */}
            <div className="border rounded-lg p-4 sm:p-6 shadow-md" style={{borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-1)'}}>
                <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
                    <div>
                        <h2 className="text-2xl md:text-3xl font-bold text-primary font-display" style={{color: 'var(--color-text-primary)'}}>Bot Dashboard</h2>
                        <p className="text-sm text-secondary mt-1 flex flex-wrap items-center gap-x-3 gap-y-1" style={{color: 'var(--color-text-secondary)'}}>
                            <span>Status: <span className="font-semibold" style={{color: statusColor}}>{status}</span></span>
                            {isRunning && (
                                <>
                                    <span className="opacity-40">|</span>
                                    <span>Next News Fetch: <span className="font-mono font-semibold" style={{color: 'var(--color-accent)'}}>{formatCountdown(secondsToNextFetch)}</span></span>
                                    <span className="opacity-40">|</span>
                                    <span>Next Reddit Post: <span className="font-mono font-semibold" style={{color: 'var(--color-accent)'}}>{formatCountdown(secondsToNextPost)}</span></span>
                                </>
                            )}
                        </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto">
                        <button
                            onClick={onManualFetch}
                            disabled={isFetching}
                             className="px-6 py-3 font-bold uppercase tracking-wider text-sm rounded-md transition-all duration-300 w-full sm:w-auto border"
                             style={{borderColor: 'var(--color-border)', color: 'var(--color-text-secondary)'}}
                        >
                            {isFetching ? 'Fetching...' : 'Fetch Now'}
                        </button>
                        <button
                            onClick={onToggleAutomation}
                            disabled={!isAuthenticated}
                            className={`px-6 py-3 font-bold uppercase tracking-wider text-sm rounded-md transition-all duration-300 w-full sm:w-auto border disabled:opacity-50 disabled:cursor-not-allowed ${
                                isRunning ? 'border-red-500/50 text-red-400 hover:bg-red-500/10' : 'border-accent text-accent hover:bg-accent hover:text-background'
                            }`}
                        >
                            {isRunning ? 'Stop Bot' : 'Start Bot'}
                        </button>
                    </div>
                </div>
                {!isAuthenticated && (
                    <p className="text-center text-sm bg-amber-900/20 border rounded-md p-3 mt-4" style={{borderColor: 'rgba(210, 153, 34, 0.2)', backgroundColor: 'rgba(210, 153, 34, 0.05)', color: 'var(--color-accent)'}}>
                        Please log in via <strong>Settings</strong> to enable the bot.
                    </p>
                )}
            </div>
            
            {/* Stats and Activity Log */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
                <div className="lg:col-span-1 space-y-8">
                    {/* Stats Widget */}
                    <div className="border rounded-lg p-4 sm:p-6 h-full" style={{borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-1)'}}>
                        <h3 className="text-xl font-bold font-display text-primary mb-4 pb-2 border-b" style={{borderColor: 'var(--color-border)'}}>Statistics</h3>
                        <div className="space-y-4 text-sm">
                            <div className="flex justify-between items-center">
                                <span style={{color: 'var(--color-text-secondary)'}}>Posting To</span>
                                <span className="font-semibold" style={{color: targetSubreddit ? 'var(--color-accent)' : 'var(--color-text-secondary)'}}>
                                    {targetSubreddit ? `r/${targetSubreddit}` : 'Not Set'}
                                </span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span style={{color: 'var(--color-text-secondary)'}}>Articles in Queue</span>
                                <span className="font-mono font-bold text-lg">{pendingArticles.length}</span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span style={{color: 'var(--color-text-secondary)'}}>Total Posts</span>
                                <span className="font-mono font-bold text-lg">{postingHistory.length}</span>
                            </div>
                            <div className="flex justify-between items-center border-t pt-2" style={{borderColor: 'var(--color-border)'}}>
                                <span style={{color: 'var(--color-text-secondary)'}}>Next News Fetch</span>
                                <span className="font-mono font-bold text-sm" style={{color: isRunning ? 'var(--color-accent)' : 'var(--color-text-secondary)'}}>
                                    {isRunning ? formatCountdown(secondsToNextFetch) : 'Stopped'}
                                </span>
                            </div>
                            <div className="flex justify-between items-center">
                                <span style={{color: 'var(--color-text-secondary)'}}>Next Reddit Post</span>
                                <span className="font-mono font-bold text-sm" style={{color: isRunning ? 'var(--color-accent)' : 'var(--color-text-secondary)'}}>
                                    {isRunning ? formatCountdown(secondsToNextPost) : 'Stopped'}
                                </span>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="lg:col-span-2 space-y-8">
                    {/* 7-Day Performance Chart */}
                    <div className="border rounded-lg p-4 sm:p-6" style={{borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-1)'}}>
                        <h3 className="text-xl font-bold font-display text-primary mb-4 pb-2 border-b" style={{borderColor: 'var(--color-border)', color: 'var(--color-text-primary)'}}>7-Day Performance</h3>
                        <div className="h-48 w-full mt-4">
                            <ResponsiveContainer width="100%" height="100%">
                                <BarChart data={generateChartData(postingHistory, logs)} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                    <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                                    <XAxis dataKey="name" stroke="var(--color-text-secondary)" fontSize={12} tickLine={false} axisLine={false} />
                                    <YAxis stroke="var(--color-text-secondary)" fontSize={12} tickLine={false} axisLine={false} allowDecimals={false} />
                                    <Tooltip 
                                        contentStyle={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)', color: 'var(--color-text-primary)', borderRadius: '8px' }}
                                        itemStyle={{ fontSize: '12px' }}
                                    />
                                    <Legend wrapperStyle={{ fontSize: '12px' }} />
                                    <Bar dataKey="success" name="Successful Posts" fill="#34D399" radius={[4, 4, 0, 0]} maxBarSize={40} />
                                    <Bar dataKey="failures" name="Errors/Failures" fill="#F87171" radius={[4, 4, 0, 0]} maxBarSize={40} />
                                </BarChart>
                            </ResponsiveContainer>
                        </div>
                    </div>

                    {/* 30-Day Relevance Score Trend */}
                    <div className="border rounded-lg p-4 sm:p-6" style={{borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-1)'}}>
                        <div className="flex justify-between items-center mb-4 pb-2 border-b" style={{borderColor: 'var(--color-border)'}}>
                            <h3 className="text-xl font-bold font-display text-primary" style={{color: 'var(--color-text-primary)'}}>30-Day Relevance Score Trend</h3>
                            <span className="text-xs px-2 py-1 rounded font-semibold bg-emerald-900/20 text-emerald-400 border border-emerald-500/20">
                                Min Score: {automationSettings.minimumScore}
                            </span>
                        </div>
                        <div className="h-48 w-full mt-4 flex items-center justify-center">
                            {postingHistory.filter(p => p.postedAt && (Date.now() - p.postedAt) <= 30 * 24 * 60 * 60 * 1000).length === 0 ? (
                                <div className="text-center py-8">
                                    <p className="text-sm" style={{color: 'var(--color-text-secondary)'}}>No successful posts in the last 30 days to compute trend score.</p>
                                    <p className="text-xs opacity-60 mt-1">Once posts are automatically published, their score trend will plot here.</p>
                                </div>
                            ) : (
                                <ResponsiveContainer width="100%" height="100%">
                                    <AreaChart data={generate30DayScoreTrendData(postingHistory, automationSettings.minimumScore)} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                                        <defs>
                                            <linearGradient id="scoreColor" x1="0" y1="0" x2="0" y2="1">
                                                <stop offset="5%" stopColor="#34D399" stopOpacity={0.3}/>
                                                <stop offset="95%" stopColor="#34D399" stopOpacity={0}/>
                                            </linearGradient>
                                        </defs>
                                        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border)" vertical={false} />
                                        <XAxis dataKey="name" stroke="var(--color-text-secondary)" fontSize={10} tickLine={false} axisLine={false} />
                                        <YAxis stroke="var(--color-text-secondary)" fontSize={10} tickLine={false} axisLine={false} allowDecimals={false} />
                                        <Tooltip 
                                            content={({ active, payload }) => {
                                                if (active && payload && payload.length) {
                                                    const data = payload[0].payload;
                                                    return (
                                                        <div className="p-3 border rounded-lg shadow-md text-xs font-sans" style={{ backgroundColor: 'var(--color-background)', borderColor: 'var(--color-border)', color: 'var(--color-text-primary)' }}>
                                                            <p className="font-bold opacity-80 mb-1">{data.name}</p>
                                                            {data.postsCount > 0 ? (
                                                                <>
                                                                    <p className="text-emerald-400 font-semibold mb-0.5">Avg Relevance: <span className="font-mono text-sm">{data.score}</span></p>
                                                                    <p className="text-secondary opacity-80">Posts published: <span className="font-mono font-bold">{data.postsCount}</span></p>
                                                                </>
                                                            ) : (
                                                                <p className="opacity-60">No posts published on this day</p>
                                                            )}
                                                        </div>
                                                    );
                                                }
                                                return null;
                                            }}
                                        />
                                        <Area type="monotone" dataKey="score" stroke="#34D399" strokeWidth={2} fillOpacity={1} fill="url(#scoreColor)" />
                                    </AreaChart>
                                </ResponsiveContainer>
                            )}
                        </div>
                    </div>

                    {/* Activity Log */}
                    <div className="border rounded-lg p-4 sm:p-6" style={{borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-1)'}}>
                        <h3 className="text-xl font-bold font-display text-primary mb-4" style={{color: 'var(--color-text-primary)'}}>Activity Log</h3>
                        <div className="border rounded-md p-3 h-64 overflow-y-auto font-mono text-xs space-y-2" style={{borderColor: 'var(--color-border)', color: 'var(--color-text-secondary)', backgroundColor: 'var(--color-background)'}}>
                            {logs.length > 0 ? logs.map((log, index) => (
                                <LogDisplay key={`${log.timestamp}-${index}`} log={log} />
                            )) : <p className="p-4 text-center">System idle. Start the bot to see activity.</p>}
                        </div>
                    </div>
                </div>
            </div>

            {/* Article Queue */}
            <div>
                 <ArticleQueue 
                     articles={pendingArticles} 
                     onRemove={onRemoveArticleFromQueue} 
                     settings={automationSettings}
                     learnedBiases={learnedBiases}
                 />
            </div>

            {/* Posting History */}
            <div>
                 <div className="border rounded-lg p-4 sm:p-6" style={{borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-1)'}}>
                    <h2 className="text-xl font-bold font-display text-primary mb-4" style={{color: 'var(--color-text-primary)'}}>
                        Posting History
                    </h2>
                     <div className="space-y-4 max-h-96 overflow-y-auto pr-2">
                        {postingHistory.length > 0 ? (
                            postingHistory.map(item => <PostedItemCard key={item.id} item={item} />)
                        ) : (
                            <div className="text-center my-12">
                                <h3 className="text-2xl font-bold font-display">No Posts Yet</h3>
                                <p style={{color: 'var(--color-text-secondary)'}}>Start the bot to begin posting. History will appear here.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default Dashboard;