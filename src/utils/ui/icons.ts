import {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Album,
  Activity,
  Bookmark,
  Box,
  Check,
  CircleAlert,
  Cog,
  Copy,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Database,
  Download,
  ExternalLink,
  FileCode,
  Gamepad2,
  Globe,
  GripVertical,
  Heart,
  Home,
  Info,
  Library,
  LocateFixed,
  Link,
  List,
  ListPlus,
  ListX,
  Loader2,
  LogIn,
  LogOut,
  MailCheck,
  Maximize,
  Maximize2,
  Menu,
  MicVocal,
  Minus,
  Moon,
  MoonStar,
  MoreHorizontal,
  Network,
  Music,
  Palette,
  PanelsTopLeft,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  RotateCw,
  Save,
  Search,
  Send,
  Shield,
  Settings2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  User,
  Volume1,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
  Wrench,
} from 'lucide';

const lucide: Record<string, any> = {
  ArrowLeft,
  ArrowRight,
  ArrowUpDown,
  Album,
  Activity,
  Bookmark,
  Box,
  Check,
  CircleAlert,
  Copy,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Database,
  Download,
  ExternalLink,
  FileCode,
  Gamepad2,
  Globe,
  GripVertical,
  Heart,
  Home,
  Info,
  Library,
  LocateFixed,
  Link,
  List,
  ListPlus,
  ListX,
  Loader2,
  LogIn,
  LogOut,
  MailCheck,
  Maximize,
  Maximize2,
  Menu,
  MicVocal,
  Minus,
  Moon,
  MoonStar,
  MoreHorizontal,
  Network,
  Music,
  Palette,
  PanelsTopLeft,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Repeat,
  RotateCw,
  Save,
  Search,
  Send,
  Cog,
  Shield,
  Settings2,
  Shuffle,
  SkipBack,
  SkipForward,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  User,
  Wrench,
  Volume1,
  Volume2,
  VolumeX,
  X,
  ZoomIn,
};

const SVG_NS = 'http://www.w3.org/2000/svg';
const ICON_SELECTOR = '[data-lucide]:not([data-lucide-ready="true"])';
const ICON_ATTRS: Record<string, string> = {
  xmlns: SVG_NS,
  width: '24',
  height: '24',
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  'stroke-width': '2',
  'stroke-linecap': 'round',
  'stroke-linejoin': 'round',
  'data-lucide-ready': 'true',
};

const icons = new Map<string, SVGSVGElement>();

export function replaceIcons(scope: ParentNode = document) {
  const targets = Array.from(scope.querySelectorAll(ICON_SELECTOR));
  if (scope instanceof Element && scope.matches(ICON_SELECTOR)) targets.unshift(scope);

  for (const el of targets) {
    const name = el.getAttribute('data-lucide')!;
    let template = icons.get(name);

    if (!template) {
      const data =
        lucide[name.replace(/(^|-)(\w)/g, (_, __, c) => c.toUpperCase())] ?? lucide.Globe;

      template = document.createElementNS(SVG_NS, 'svg');
      for (const k in ICON_ATTRS) template.setAttribute(k, ICON_ATTRS[k]);
      template.setAttribute('data-lucide', name);
      for (const [tag, props] of data) {
        const child = document.createElementNS(SVG_NS, tag);
        for (const k in props) child.setAttribute(k, props[k]);
        template.appendChild(child);
      }
      icons.set(name, template);
    }

    const svg = template.cloneNode(true) as SVGSVGElement;
    for (const { name: k, value } of el.attributes) {
      if (k !== 'data-lucide' && k !== 'data-lucide-ready') svg.setAttribute(k, value);
    }
    el.replaceWith(svg);
  }
}
