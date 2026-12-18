import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { printerPlugin } from './server/printer'

export default defineConfig({ plugins: [react(), printerPlugin()] })
