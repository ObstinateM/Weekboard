export const toggleTheme = () => {
  const dark = document.documentElement.classList.toggle("dark")
  try {
    localStorage.setItem("wb-theme", dark ? "dark" : "light")
  } catch {
    /* storage unavailable */
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0b0d0c" : "#f3f4f0")
}
