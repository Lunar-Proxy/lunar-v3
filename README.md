<p align="center">
  <img src="./lunar.svg" alt="Lunar" width="360">
</p>

<p align="left">
  <a href="https://discord.gg/algebra">
    <img src="https://skillicons.dev/icons?i=discord" alt="Join our Discord">
  </a>
  &nbsp;
  <a href="https://github.com/lunar-proxy/lunar-v3">
    <img src="https://skillicons.dev/icons?i=github" alt="View on GitHub">
  </a>
</p>

#

Lunar v3 is a feature-packed, modern, browser-inspired tabbed web proxy designed to bypass censorship while maintaining a familiar, browser-like experience.

# Deploying


## Deployment via Terminal

> **Note**  
> Before deploying, install:
>
> - [Git](https://git-scm.com/downloads)
> - [Node.js](https://nodejs.org/en/download/prebuilt-installer)
>
> Then install **pnpm**:
>
> ```bash
> npm install -g pnpm
> ```

### Production

1. Clone the repository:

   ```bash
   git clone https://github.com/lunar-proxy/lunar-v3
   cd lunar-v3
   ```

2. Install dependencies and start the server:
   ```bash
   pnpm install
   pnpm start
   ```

### Development

If you are actively developing Lunar v2, use the development server to avoid constant rebuilds:

```bash
pnpm install
pnpm dev
```

---