import { render } from 'preact'
import '@fontsource-variable/grenze-gotisch'
import '@fontsource/alegreya-sans/400.css'
import '@fontsource/alegreya-sans/400-italic.css'
import '@fontsource/alegreya-sans/700.css'
import './style.css'
import { App } from './ui/App'

render(<App />, document.getElementById('app')!)
