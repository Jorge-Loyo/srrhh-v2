// vite.config.ts
import { defineConfig } from "file:///mnt/c/Desarrollo/SRH/SRRHH-Legacy/node_modules/.pnpm/vite@5.4.21_@types+node@20.19.43_terser@5.51.2/node_modules/vite/dist/node/index.js";
import react from "file:///mnt/c/Desarrollo/SRH/SRRHH-Legacy/node_modules/.pnpm/@vitejs+plugin-react@4.7.0_vite@5.4.21_@types+node@20.19.43_terser@5.51.2_/node_modules/@vitejs/plugin-react/dist/index.js";
import path from "path";
import { VitePWA } from "file:///mnt/c/Desarrollo/SRH/SRRHH-Legacy/node_modules/.pnpm/vite-plugin-pwa@1.3.0_vite@5.4.21_@types+node@20.19.43_terser@5.51.2__workbox-build@7.4.1_@ty_ccvfauwvjdbppmugjxouoyy34i/node_modules/vite-plugin-pwa/dist/index.js";
var __vite_injected_original_dirname = "/mnt/c/Desarrollo/SRH/SRRHH-Legacy/apps/web";
var vite_config_default = defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["favicon.ico", "icons/*.svg"],
      manifest: {
        name: "SRRHH - Sistema de Recursos Humanos",
        short_name: "SRRHH",
        description: "Sistema de Recursos Humanos - Gerencia Operativa de Planificaci\xF3n y Control",
        theme_color: "#1A2B4A",
        background_color: "#F3F6F9",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "/icons/icon-192.svg", sizes: "192x192", type: "image/svg+xml" },
          { src: "/icons/icon-512.svg", sizes: "512x512", type: "image/svg+xml" }
        ]
      },
      workbox: {
        // Default es 2 MiB — el organigrama trae @xyflow/react + html-to-image
        // + @heroicons/react, que empujaron el bundle principal por encima de
        // eso. Ver también el lazy-load de OrganigramaFlowView (el más pesado
        // de los tres) en OrganigramaDetallePage.tsx, que baja el bundle
        // principal pero no lo suficiente como para no necesitar este ajuste.
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        globPatterns: ["**/*.{js,css,html,ico,png,svg,woff2}"],
        runtimeCaching: [
          {
            urlPattern: /^\/api\//,
            handler: "NetworkFirst",
            options: { cacheName: "api-cache", networkTimeoutSeconds: 10 }
          }
        ]
      }
    })
  ],
  resolve: {
    alias: {
      "@": path.resolve(__vite_injected_original_dirname, "./src")
    }
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: "dist",
    sourcemap: false,
    rollupOptions: {
      output: {
        // Aislar en chunks propios SOLO los vendors que conviene forzar: React
        // (común a todo, cacheable entre deploys que no lo tocan), @xyflow/react
        // (pesado, exclusivo del organigrama) y @heroicons (iconos compartidos).
        // El resto de node_modules devuelve undefined a propósito: así Rollup
        // los parte por la ruta/chunk lazy que los importa. En particular las
        // libs de export (jspdf/xlsx/docx/html-to-image) NO se agrupan a mano
        // —cada una es pesada y vive en rutas distintas— para no arrastrar un
        // mega-chunk a una página que usa solo una de ellas. Todas cuelgan de
        // páginas lazy, así que ya salen del bundle inicial igual.
        manualChunks(id) {
          if (!id.includes("node_modules")) return void 0;
          if (/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(id)) {
            return "react";
          }
          if (/node_modules\/@xyflow\//.test(id)) return "xyflow";
          if (/node_modules\/@heroicons\//.test(id)) return "icons";
          return void 0;
        }
      }
    }
  }
});
export {
  vite_config_default as default
};
//# sourceMappingURL=data:application/json;base64,ewogICJ2ZXJzaW9uIjogMywKICAic291cmNlcyI6IFsidml0ZS5jb25maWcudHMiXSwKICAic291cmNlc0NvbnRlbnQiOiBbImNvbnN0IF9fdml0ZV9pbmplY3RlZF9vcmlnaW5hbF9kaXJuYW1lID0gXCIvbW50L2MvRGVzYXJyb2xsby9TUkgvU1JSSEgtTGVnYWN5L2FwcHMvd2ViXCI7Y29uc3QgX192aXRlX2luamVjdGVkX29yaWdpbmFsX2ZpbGVuYW1lID0gXCIvbW50L2MvRGVzYXJyb2xsby9TUkgvU1JSSEgtTGVnYWN5L2FwcHMvd2ViL3ZpdGUuY29uZmlnLnRzXCI7Y29uc3QgX192aXRlX2luamVjdGVkX29yaWdpbmFsX2ltcG9ydF9tZXRhX3VybCA9IFwiZmlsZTovLy9tbnQvYy9EZXNhcnJvbGxvL1NSSC9TUlJISC1MZWdhY3kvYXBwcy93ZWIvdml0ZS5jb25maWcudHNcIjtpbXBvcnQgeyBkZWZpbmVDb25maWcgfSBmcm9tICd2aXRlJ1xuaW1wb3J0IHJlYWN0IGZyb20gJ0B2aXRlanMvcGx1Z2luLXJlYWN0J1xuaW1wb3J0IHBhdGggZnJvbSAncGF0aCdcbmltcG9ydCB7IFZpdGVQV0EgfSBmcm9tICd2aXRlLXBsdWdpbi1wd2EnXG5cbmV4cG9ydCBkZWZhdWx0IGRlZmluZUNvbmZpZyh7XG4gIHBsdWdpbnM6IFtcbiAgICByZWFjdCgpLFxuICAgIFZpdGVQV0Eoe1xuICAgICAgcmVnaXN0ZXJUeXBlOiAnYXV0b1VwZGF0ZScsXG4gICAgICBpbmNsdWRlQXNzZXRzOiBbJ2Zhdmljb24uaWNvJywgJ2ljb25zLyouc3ZnJ10sXG4gICAgICBtYW5pZmVzdDoge1xuICAgICAgICBuYW1lOiAnU1JSSEggLSBTaXN0ZW1hIGRlIFJlY3Vyc29zIEh1bWFub3MnLFxuICAgICAgICBzaG9ydF9uYW1lOiAnU1JSSEgnLFxuICAgICAgICBkZXNjcmlwdGlvbjogJ1Npc3RlbWEgZGUgUmVjdXJzb3MgSHVtYW5vcyAtIEdlcmVuY2lhIE9wZXJhdGl2YSBkZSBQbGFuaWZpY2FjaVx1MDBGM24geSBDb250cm9sJyxcbiAgICAgICAgdGhlbWVfY29sb3I6ICcjMUEyQjRBJyxcbiAgICAgICAgYmFja2dyb3VuZF9jb2xvcjogJyNGM0Y2RjknLFxuICAgICAgICBkaXNwbGF5OiAnc3RhbmRhbG9uZScsXG4gICAgICAgIHN0YXJ0X3VybDogJy8nLFxuICAgICAgICBpY29uczogW1xuICAgICAgICAgIHsgc3JjOiAnL2ljb25zL2ljb24tMTkyLnN2ZycsIHNpemVzOiAnMTkyeDE5MicsIHR5cGU6ICdpbWFnZS9zdmcreG1sJyB9LFxuICAgICAgICAgIHsgc3JjOiAnL2ljb25zL2ljb24tNTEyLnN2ZycsIHNpemVzOiAnNTEyeDUxMicsIHR5cGU6ICdpbWFnZS9zdmcreG1sJyB9LFxuICAgICAgICBdLFxuICAgICAgfSxcbiAgICAgIHdvcmtib3g6IHtcbiAgICAgICAgLy8gRGVmYXVsdCBlcyAyIE1pQiBcdTIwMTQgZWwgb3JnYW5pZ3JhbWEgdHJhZSBAeHlmbG93L3JlYWN0ICsgaHRtbC10by1pbWFnZVxuICAgICAgICAvLyArIEBoZXJvaWNvbnMvcmVhY3QsIHF1ZSBlbXB1amFyb24gZWwgYnVuZGxlIHByaW5jaXBhbCBwb3IgZW5jaW1hIGRlXG4gICAgICAgIC8vIGVzby4gVmVyIHRhbWJpXHUwMEU5biBlbCBsYXp5LWxvYWQgZGUgT3JnYW5pZ3JhbWFGbG93VmlldyAoZWwgbVx1MDBFMXMgcGVzYWRvXG4gICAgICAgIC8vIGRlIGxvcyB0cmVzKSBlbiBPcmdhbmlncmFtYURldGFsbGVQYWdlLnRzeCwgcXVlIGJhamEgZWwgYnVuZGxlXG4gICAgICAgIC8vIHByaW5jaXBhbCBwZXJvIG5vIGxvIHN1ZmljaWVudGUgY29tbyBwYXJhIG5vIG5lY2VzaXRhciBlc3RlIGFqdXN0ZS5cbiAgICAgICAgbWF4aW11bUZpbGVTaXplVG9DYWNoZUluQnl0ZXM6IDQgKiAxMDI0ICogMTAyNCxcbiAgICAgICAgZ2xvYlBhdHRlcm5zOiBbJyoqLyoue2pzLGNzcyxodG1sLGljbyxwbmcsc3ZnLHdvZmYyfSddLFxuICAgICAgICBydW50aW1lQ2FjaGluZzogW1xuICAgICAgICAgIHtcbiAgICAgICAgICAgIHVybFBhdHRlcm46IC9eXFwvYXBpXFwvLyxcbiAgICAgICAgICAgIGhhbmRsZXI6ICdOZXR3b3JrRmlyc3QnLFxuICAgICAgICAgICAgb3B0aW9uczogeyBjYWNoZU5hbWU6ICdhcGktY2FjaGUnLCBuZXR3b3JrVGltZW91dFNlY29uZHM6IDEwIH0sXG4gICAgICAgICAgfSxcbiAgICAgICAgXSxcbiAgICAgIH0sXG4gICAgfSksXG4gIF0sXG4gIHJlc29sdmU6IHtcbiAgICBhbGlhczoge1xuICAgICAgJ0AnOiBwYXRoLnJlc29sdmUoX19kaXJuYW1lLCAnLi9zcmMnKSxcbiAgICB9LFxuICB9LFxuICBzZXJ2ZXI6IHtcbiAgICBwb3J0OiA1MTczLFxuICAgIHByb3h5OiB7XG4gICAgICAnL2FwaSc6IHtcbiAgICAgICAgdGFyZ2V0OiAnaHR0cDovL2xvY2FsaG9zdDozMDAwJyxcbiAgICAgICAgY2hhbmdlT3JpZ2luOiB0cnVlLFxuICAgICAgfSxcbiAgICB9LFxuICB9LFxuICBidWlsZDoge1xuICAgIG91dERpcjogJ2Rpc3QnLFxuICAgIHNvdXJjZW1hcDogZmFsc2UsXG4gICAgcm9sbHVwT3B0aW9uczoge1xuICAgICAgb3V0cHV0OiB7XG4gICAgICAgIC8vIEFpc2xhciBlbiBjaHVua3MgcHJvcGlvcyBTT0xPIGxvcyB2ZW5kb3JzIHF1ZSBjb252aWVuZSBmb3J6YXI6IFJlYWN0XG4gICAgICAgIC8vIChjb21cdTAwRkFuIGEgdG9kbywgY2FjaGVhYmxlIGVudHJlIGRlcGxveXMgcXVlIG5vIGxvIHRvY2FuKSwgQHh5Zmxvdy9yZWFjdFxuICAgICAgICAvLyAocGVzYWRvLCBleGNsdXNpdm8gZGVsIG9yZ2FuaWdyYW1hKSB5IEBoZXJvaWNvbnMgKGljb25vcyBjb21wYXJ0aWRvcykuXG4gICAgICAgIC8vIEVsIHJlc3RvIGRlIG5vZGVfbW9kdWxlcyBkZXZ1ZWx2ZSB1bmRlZmluZWQgYSBwcm9wXHUwMEYzc2l0bzogYXNcdTAwRUQgUm9sbHVwXG4gICAgICAgIC8vIGxvcyBwYXJ0ZSBwb3IgbGEgcnV0YS9jaHVuayBsYXp5IHF1ZSBsb3MgaW1wb3J0YS4gRW4gcGFydGljdWxhciBsYXNcbiAgICAgICAgLy8gbGlicyBkZSBleHBvcnQgKGpzcGRmL3hsc3gvZG9jeC9odG1sLXRvLWltYWdlKSBOTyBzZSBhZ3J1cGFuIGEgbWFub1xuICAgICAgICAvLyBcdTIwMTRjYWRhIHVuYSBlcyBwZXNhZGEgeSB2aXZlIGVuIHJ1dGFzIGRpc3RpbnRhc1x1MjAxNCBwYXJhIG5vIGFycmFzdHJhciB1blxuICAgICAgICAvLyBtZWdhLWNodW5rIGEgdW5hIHBcdTAwRTFnaW5hIHF1ZSB1c2Egc29sbyB1bmEgZGUgZWxsYXMuIFRvZGFzIGN1ZWxnYW4gZGVcbiAgICAgICAgLy8gcFx1MDBFMWdpbmFzIGxhenksIGFzXHUwMEVEIHF1ZSB5YSBzYWxlbiBkZWwgYnVuZGxlIGluaWNpYWwgaWd1YWwuXG4gICAgICAgIG1hbnVhbENodW5rcyhpZCkge1xuICAgICAgICAgIGlmICghaWQuaW5jbHVkZXMoJ25vZGVfbW9kdWxlcycpKSByZXR1cm4gdW5kZWZpbmVkXG4gICAgICAgICAgaWYgKC9ub2RlX21vZHVsZXNcXC8ocmVhY3R8cmVhY3QtZG9tfHJlYWN0LXJvdXRlcnxyZWFjdC1yb3V0ZXItZG9tfHNjaGVkdWxlcilcXC8vLnRlc3QoaWQpKSB7XG4gICAgICAgICAgICByZXR1cm4gJ3JlYWN0J1xuICAgICAgICAgIH1cbiAgICAgICAgICBpZiAoL25vZGVfbW9kdWxlc1xcL0B4eWZsb3dcXC8vLnRlc3QoaWQpKSByZXR1cm4gJ3h5ZmxvdydcbiAgICAgICAgICBpZiAoL25vZGVfbW9kdWxlc1xcL0BoZXJvaWNvbnNcXC8vLnRlc3QoaWQpKSByZXR1cm4gJ2ljb25zJ1xuICAgICAgICAgIHJldHVybiB1bmRlZmluZWRcbiAgICAgICAgfSxcbiAgICAgIH0sXG4gICAgfSxcbiAgfSxcbn0pXG4iXSwKICAibWFwcGluZ3MiOiAiO0FBQW1ULFNBQVMsb0JBQW9CO0FBQ2hWLE9BQU8sV0FBVztBQUNsQixPQUFPLFVBQVU7QUFDakIsU0FBUyxlQUFlO0FBSHhCLElBQU0sbUNBQW1DO0FBS3pDLElBQU8sc0JBQVEsYUFBYTtBQUFBLEVBQzFCLFNBQVM7QUFBQSxJQUNQLE1BQU07QUFBQSxJQUNOLFFBQVE7QUFBQSxNQUNOLGNBQWM7QUFBQSxNQUNkLGVBQWUsQ0FBQyxlQUFlLGFBQWE7QUFBQSxNQUM1QyxVQUFVO0FBQUEsUUFDUixNQUFNO0FBQUEsUUFDTixZQUFZO0FBQUEsUUFDWixhQUFhO0FBQUEsUUFDYixhQUFhO0FBQUEsUUFDYixrQkFBa0I7QUFBQSxRQUNsQixTQUFTO0FBQUEsUUFDVCxXQUFXO0FBQUEsUUFDWCxPQUFPO0FBQUEsVUFDTCxFQUFFLEtBQUssdUJBQXVCLE9BQU8sV0FBVyxNQUFNLGdCQUFnQjtBQUFBLFVBQ3RFLEVBQUUsS0FBSyx1QkFBdUIsT0FBTyxXQUFXLE1BQU0sZ0JBQWdCO0FBQUEsUUFDeEU7QUFBQSxNQUNGO0FBQUEsTUFDQSxTQUFTO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBLFFBTVAsK0JBQStCLElBQUksT0FBTztBQUFBLFFBQzFDLGNBQWMsQ0FBQyxzQ0FBc0M7QUFBQSxRQUNyRCxnQkFBZ0I7QUFBQSxVQUNkO0FBQUEsWUFDRSxZQUFZO0FBQUEsWUFDWixTQUFTO0FBQUEsWUFDVCxTQUFTLEVBQUUsV0FBVyxhQUFhLHVCQUF1QixHQUFHO0FBQUEsVUFDL0Q7QUFBQSxRQUNGO0FBQUEsTUFDRjtBQUFBLElBQ0YsQ0FBQztBQUFBLEVBQ0g7QUFBQSxFQUNBLFNBQVM7QUFBQSxJQUNQLE9BQU87QUFBQSxNQUNMLEtBQUssS0FBSyxRQUFRLGtDQUFXLE9BQU87QUFBQSxJQUN0QztBQUFBLEVBQ0Y7QUFBQSxFQUNBLFFBQVE7QUFBQSxJQUNOLE1BQU07QUFBQSxJQUNOLE9BQU87QUFBQSxNQUNMLFFBQVE7QUFBQSxRQUNOLFFBQVE7QUFBQSxRQUNSLGNBQWM7QUFBQSxNQUNoQjtBQUFBLElBQ0Y7QUFBQSxFQUNGO0FBQUEsRUFDQSxPQUFPO0FBQUEsSUFDTCxRQUFRO0FBQUEsSUFDUixXQUFXO0FBQUEsSUFDWCxlQUFlO0FBQUEsTUFDYixRQUFRO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUE7QUFBQTtBQUFBO0FBQUEsUUFVTixhQUFhLElBQUk7QUFDZixjQUFJLENBQUMsR0FBRyxTQUFTLGNBQWMsRUFBRyxRQUFPO0FBQ3pDLGNBQUksNEVBQTRFLEtBQUssRUFBRSxHQUFHO0FBQ3hGLG1CQUFPO0FBQUEsVUFDVDtBQUNBLGNBQUksMEJBQTBCLEtBQUssRUFBRSxFQUFHLFFBQU87QUFDL0MsY0FBSSw2QkFBNkIsS0FBSyxFQUFFLEVBQUcsUUFBTztBQUNsRCxpQkFBTztBQUFBLFFBQ1Q7QUFBQSxNQUNGO0FBQUEsSUFDRjtBQUFBLEVBQ0Y7QUFDRixDQUFDOyIsCiAgIm5hbWVzIjogW10KfQo=
