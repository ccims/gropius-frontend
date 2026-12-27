/**
 * Maps the values like `Promise.all(values.map(action))`, but with only a few actions at the same time.
 * After a failure no further ones are started.
 */
export async function mapLimited<T, R>(values: T[], action: (value: T) => Promise<R>, limit = 8): Promise<R[]> {
    const results: R[] = new Array(values.length);
    let next = 0;
    const work = async () => {
        while (next < values.length) {
            const index = next++;
            try {
                results[index] = await action(values[index]);
            } catch (error) {
                next = values.length;
                throw error;
            }
        }
    };
    await Promise.all(Array.from({ length: Math.min(limit, values.length) }, work));
    return results;
}
