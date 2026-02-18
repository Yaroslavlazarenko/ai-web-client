declare module 'markdown-it-texmath' {
    import type MarkdownIt from 'markdown-it';
    const texmath: (md: MarkdownIt, options: any) => void;
    export default texmath;
}