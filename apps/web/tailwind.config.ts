import type {Config} from 'tailwindcss';
export default {darkMode:'class',content:['./src/**/*.{ts,tsx}'],theme:{extend:{colors:{surface:'rgb(var(--surface) / <alpha-value>)',ink:'rgb(var(--ink) / <alpha-value>)',accent:'rgb(var(--accent) / <alpha-value>)',panel:'rgb(var(--panel) / <alpha-value>)'},fontFamily:{sans:['var(--font-ui)','system-ui']}}},plugins:[]} satisfies Config;
