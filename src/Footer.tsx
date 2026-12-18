const repository = 'https://github.com/BRPollak/DYMOmite'

export function Footer() {
  return <footer className="app-footer row">
    <span>© 2026 Benjamin Pollak</span>
    <span aria-hidden="true">·</span>
    <a href={repository + '/blob/main/LICENSE'} target="_blank" rel="noopener noreferrer">MIT License</a>
    <span aria-hidden="true">·</span>
    <a href={repository} target="_blank" rel="noopener noreferrer">GitHub</a>
  </footer>
}
