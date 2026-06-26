import React from 'react';
import type { FetchedArticle, AutomationSettings } from '../types';
import { calculateArticleScore, parseKeywordsWithScores, parseBlocklist, shouldBlockArticle } from '../utils';

interface ArticleQueueProps {
    articles: FetchedArticle[];
    onRemove: (articleId: string) => void;
    settings: AutomationSettings;
    learnedBiases: Map<string, number>;
}

const QueuedArticleCard: React.FC<{ 
    article: FetchedArticle; 
    onRemove: (id: string) => void;
    settings: AutomationSettings;
    learnedBiases: Map<string, number>;
}> = ({ article, onRemove, settings, learnedBiases }) => {
    const inclusionMap = parseKeywordsWithScores(settings.includeKeywords, 1);
    const exclusionMap = parseKeywordsWithScores(settings.excludeKeywords, -10);
    const blockRules = parseBlocklist(settings.blocklistKeywords);
    const combinedScoredKeywords = new Map([...inclusionMap, ...exclusionMap]);
    const authorityMap = parseKeywordsWithScores(settings.sourceAuthorityScores, 0);

    const isBlocked = shouldBlockArticle(article, blockRules);
    const scoreDetails = calculateArticleScore(article, combinedScoredKeywords, authorityMap, learnedBiases);
    const score = scoreDetails.total;
    const isEligible = !isBlocked && score >= settings.minimumScore;

    return (
        <div 
            className="p-4 rounded-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 animate-fade-in"
            style={{backgroundColor: 'var(--color-surface-1)', border: '1px solid var(--color-border)'}}
        >
            <div className="flex-grow overflow-hidden">
                <div className="flex items-center gap-2 flex-wrap mb-1">
                     <span className='text-sm font-semibold text-secondary' style={{color: 'var(--color-text-secondary)'}}>
                        {article.sourceName}
                     </span>
                     <span className="text-xs opacity-40">•</span>
                     <span className="text-xs text-secondary" style={{color: 'var(--color-text-secondary)'}}>
                        {new Date(article.pubDate).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}
                     </span>
                     {isBlocked ? (
                         <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-red-900/20 text-red-400 border border-red-500/20">
                             Blocked
                         </span>
                     ) : (
                         <span className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                             isEligible 
                                 ? 'bg-emerald-950/40 text-emerald-400 border-emerald-500/20' 
                                 : 'bg-zinc-800/60 text-zinc-400 border-zinc-700'
                         }`}>
                             Score: {score} {isEligible ? '(Eligible)' : `(< ${settings.minimumScore})`}
                         </span>
                     )}
                 </div>
                <h3 className="font-semibold truncate" style={{color: 'var(--color-text-primary)'}} title={article.title}>
                    {article.title}
                </h3>
                 <p className="text-xs truncate text-secondary" style={{color: 'var(--color-text-secondary)'}}>
                    {article.description}
                 </p>
            </div>
            <div className="flex-shrink-0">
                <button 
                    onClick={() => onRemove(article.id)}
                    className="font-semibold text-sm transition-colors text-red-400/80 hover:text-red-400"
                    aria-label={`Remove ${article.title} from queue`}
                >
                    Dismiss
                </button>
            </div>
        </div>
    );
};

const ArticleQueue: React.FC<ArticleQueueProps> = ({ articles, onRemove, settings, learnedBiases }) => {
    return (
         <div className="border rounded-lg p-4 sm:p-6" style={{borderColor: 'var(--color-border)', backgroundColor: 'var(--color-surface-1)'}}>
            <h2 className="text-xl font-bold font-display text-primary mb-4" style={{color: 'var(--color-text-primary)'}}>
                Article Queue ({articles.length})
            </h2>
             <div className="space-y-4 max-h-96 overflow-y-auto pr-2">
                {articles.length > 0 ? (
                    articles.map(item => (
                        <QueuedArticleCard 
                            key={item.id} 
                            article={item} 
                            onRemove={onRemove} 
                            settings={settings}
                            learnedBiases={learnedBiases}
                        />
                    ))
                ) : (
                    <div className="text-center my-12">
                        <h3 className="text-2xl font-bold font-display animate-pulse">Queue is Empty</h3>
                        <p style={{color: 'var(--color-text-secondary)'}}>Use "Fetch Now" or start the bot to find new articles.</p>
                    </div>
                )}
            </div>
        </div>
    );
};

export default ArticleQueue;