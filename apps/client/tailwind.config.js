/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        pulse: {
          ink: "#07111d",
          panel: "#101e2c",
          lime: "#c6f36b",
          cyan: "#5de2e7"
        }
      },
      boxShadow: {
        glow: "0 0 32px rgba(198,243,107,.15)"
      }
    }
  },
  plugins: []
};
