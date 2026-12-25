import type { ErrorMessage, SiteTargetPlugin } from '../../../targets/types';
import './issue-list.css';

/** "3 things to check": what the site changes or drops, explained by the target's own registry. */
export function IssueList({
    issues,
    plugin,
}: {
    issues: readonly ErrorMessage[];
    plugin: SiteTargetPlugin<any>;
}) {
    const seenTypes = new Set<string>();
    return (
        <ul className="issue-list">
            {issues.map(({ id, props }, i) => {
                const Component = plugin.errorRegistry[id];
                if (!Component) return null;
                const isFirstOfType = !seenTypes.has(id);
                seenTypes.add(id);
                return (
                    <li key={i}>
                        <Component {...props} isFirstOfType={isFirstOfType} />
                    </li>
                );
            })}
        </ul>
    );
}

export const issueCount = (count: number) =>
    count === 1 ? '1 thing to check' : `${count} things to check`;
