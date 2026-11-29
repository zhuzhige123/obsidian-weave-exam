/**
 * Deep-clone JSON-serializable domain data.
 *
 * Prefer structuredClone for plain objects; fall back to JSON when the value
 * is a Svelte $state Proxy (or otherwise non-cloneable). FSRS / review /
 * stats snapshots are vault-JSON shaped, so JSON fallback is semantically correct.
 */
export function cloneSerializable<T>(value: T): T {
	if (value === null || value === undefined) {
		return value;
	}

	try {
		return structuredClone(value);
	} catch {
		return JSON.parse(JSON.stringify(value)) as T;
	}
}
