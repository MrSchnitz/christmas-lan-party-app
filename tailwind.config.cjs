/** @type {import('tailwindcss').Config} */
module.exports = {
  darkMode: ["class", '[data-theme="winter"]'],
  important: true,
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      spacing: {
        500: "500px",
      },
    },
  },
  plugins: [require("daisyui"), require("@tailwindcss/typography")],
};
