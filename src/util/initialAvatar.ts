/** Background and text, the same tones as the containers of the light theme, readable in both themes */
const colors = [
    ["#d1e4ff", "#001d36"],
    ["#d7e3f8", "#101c2b"],
    ["#f3daff", "#251431"],
    ["#ffdcc2", "#2e1500"],
    ["#c4eed0", "#00210e"]
];

/** A picture with the first letter of the name as data URL, for users whose own picture cannot be loaded */
export function initialAvatar(name: string): string {
    const letter = Array.from(name.trim()).at(0)?.toLocaleUpperCase() ?? "?";
    const hash = Array.from(name).reduce((sum, char) => (sum * 31 + char.codePointAt(0)!) % 65521, 0);
    const [background, text] = colors[hash % colors.length];
    // the letter comes from another system and must not become markup
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="150" height="150"><rect width="40" height="40" fill="${background}"/><text x="20" y="20" dy=".35em" text-anchor="middle" font-family="Roboto, sans-serif" font-size="20" font-weight="500" fill="${text}">&#${letter.codePointAt(0)};</text></svg>`;
    return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}
