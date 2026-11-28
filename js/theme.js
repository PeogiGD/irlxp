const themeToggle = document.querySelector("#theme-toggle");

function updateThemeToggle() {
  const isLight = document.documentElement.dataset.theme === "light";
  themeToggle.setAttribute("aria-pressed", String(isLight));
  themeToggle.setAttribute(
    "aria-label",
    `${isLight ? "Light" : "Dark"} mode active. Switch to ${isLight ? "dark" : "light"} mode`
  );
}

updateThemeToggle();
themeToggle.addEventListener("click", () => {
  const nextTheme = document.documentElement.dataset.theme === "light" ? "dark" : "light";
  document.documentElement.dataset.theme = nextTheme;
  document.documentElement.dataset.bsTheme = nextTheme;
  localStorage.setItem("irlxp-theme", nextTheme);
  updateThemeToggle();
});
