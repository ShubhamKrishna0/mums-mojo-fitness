import { Facebook, Instagram, Youtube } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  getCachedHomePageContent,
  subscribeToHomePageContent,
} from '../../services/homeContentService';

const Footer: React.FC = () => {
  const [cursiveQuote, setCursiveQuote] = useState<string>(
    () => getCachedHomePageContent().footer?.cursiveQuote || 'A Stronger, Brighter You Always ♡'
  );
  const [copyrightText, setCopyrightText] = useState<string>(
    () =>
      getCachedHomePageContent().footer?.copyrightText ||
      `© ${new Date().getFullYear()} Moms Fitness Mojo. All rights reserved.`
  );

  useEffect(() => {
    const unsub = subscribeToHomePageContent((content) => {
      if (content.footer?.cursiveQuote) {
        setCursiveQuote(content.footer.cursiveQuote);
      }
      if (content.footer?.copyrightText) {
        setCopyrightText(content.footer.copyrightText);
      }
    });
    return () => unsub();
  }, []);
  return (
    <footer className="border-t border-[#F25129]/15 bg-white">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
        {/* Main Footer Row */}
        <div className="flex flex-col lg:flex-row items-center justify-between gap-6 pb-8 border-b border-slate-100">
          {/* Brand & Tagline */}
          <Link
            to="/"
            className="flex items-center gap-3 hover:opacity-85 transition-opacity group"
            aria-label="Moms Fitness Mojo Home"
          >
            <img
                src="/logo.png"
                alt="Moms Fitness Mojo Logo"
                className="w-10 h-10 rounded-full object-cover shadow-sm ring-1 ring-[#F25129]/20"
              />

            <div className="text-left border-l border-slate-200 pl-3">
              <span className="block font-bold text-sm sm:text-base text-slate-900 leading-tight">
                Moms Fitness Mojo
              </span>
              <span className="block text-[10px] font-extrabold uppercase tracking-widest text-slate-400 mt-0.5">
                FITNESS • FRIENDSHIP • COMMUNITY
              </span>
            </div>
          </Link>

          {/* Navigation Links */}
          <nav className="flex flex-wrap items-center justify-center gap-4 sm:gap-6 text-xs sm:text-sm font-semibold text-slate-600">
            <Link to="/events" className="hover:text-[#F25129] transition-colors">
              Events
            </Link>
            <Link to="/events" className="hover:text-[#F25129] transition-colors">
              Communities
            </Link>
            <Link to="/sponsors" className="hover:text-[#F25129] transition-colors">
              Sponsors
            </Link>
            <Link to="/about" className="hover:text-[#F25129] transition-colors">
              About
            </Link>
            <Link to="/contact" className="hover:text-[#F25129] transition-colors">
              Contact
            </Link>
          </nav>

          {/* Social Icons + Cursive Accent */}
          <div className="flex items-center gap-6">
            {/* Social Icons */}
            <div className="flex items-center gap-3 text-slate-600">
              <a
                href="https://www.instagram.com/momsfitnessmojo/"
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 rounded-full bg-slate-50 hover:bg-[#FFEFE8] hover:text-[#F25129] flex items-center justify-center transition-colors"
                aria-label="Instagram"
              >
                <Instagram className="w-4 h-4" />
              </a>
              <a
                href="https://www.facebook.com/momsfitnessmojo"
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 rounded-full bg-slate-50 hover:bg-[#FFEFE8] hover:text-[#F25129] flex items-center justify-center transition-colors"
                aria-label="Facebook"
              >
                <Facebook className="w-4 h-4" />
              </a>
              <a
                href="https://www.tiktok.com/@momsfitnessmojo"
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 rounded-full bg-slate-50 hover:bg-[#FFEFE8] hover:text-[#F25129] flex items-center justify-center transition-colors"
                aria-label="TikTok"
              >
                <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                  <path d="M12.53.02C13.84 0 15.14.01 16.44 0c.08 1.53.63 3.09 1.75 4.17 1.12 1.11 2.7 1.62 4.24 1.79v4.03c-1.44-.05-2.89-.35-4.2-.97-.57-.26-1.1-.59-1.62-.93-.01 2.92.01 5.84-.02 8.75-.08 1.4-.54 2.79-1.35 3.94-1.31 1.92-3.58 3.17-5.91 3.21-1.43.08-2.86-.31-4.08-1.03-2.02-1.19-3.44-3.37-3.65-5.71-.02-.5-.03-1-.01-1.49.18-1.9 1.12-3.72 2.58-4.96 1.66-1.44 3.98-2.13 6.15-1.72.02 1.48-.04 2.96-.04 4.44-.99-.32-2.15-.23-3.02.37-.63.41-1.11 1.04-1.36 1.75-.21.51-.24 1.07-.14 1.61.24 1.64 1.82 3.02 3.5 2.87 1.12-.01 2.19-.66 2.77-1.61.19-.33.4-.67.41-1.06.1-1.79.06-3.57.07-5.36.01-4.03-.01-8.05.02-12.07z"/>
                </svg>
              </a>
              <a
                href="https://www.youtube.com/@momsfitnessmojo"
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 rounded-full bg-slate-50 hover:bg-[#FFEFE8] hover:text-[#F25129] flex items-center justify-center transition-colors"
                aria-label="YouTube"
              >
                <Youtube className="w-4 h-4" />
              </a>
              <a
                href="https://pinterest.com/momsfitnessmojo"
                target="_blank"
                rel="noopener noreferrer"
                className="w-8 h-8 rounded-full bg-slate-50 hover:bg-[#FFEFE8] hover:text-[#F25129] flex items-center justify-center transition-colors"
                aria-label="Pinterest"
              >
                <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                  <path d="M12 0a12 12 0 0 0-4.37 23.18c-.06-.55-.11-1.4.02-2 .13-.57.85-3.61.85-3.61s-.22-.44-.22-1.09c0-1.02.59-1.78 1.33-1.78.63 0 .93.47.93 1.04 0 .63-.4 1.58-.61 2.45-.17.73.37 1.33 1.09 1.33 1.31 0 2.32-1.38 2.32-3.38 0-1.76-1.27-3-3.07-3-2.09 0-3.32 1.57-3.32 3.19 0 .63.24 1.31.55 1.68.06.07.07.13.05.2-.06.24-.19.77-.22.88-.04.14-.12.17-.28.1-1.04-.48-1.69-2-1.69-3.21 0-2.61 1.9-5.01 5.48-5.01 2.87 0 5.11 2.05 5.11 4.79 0 2.86-1.8 5.16-4.3 5.16-.84 0-1.63-.44-1.9-.95l-.52 1.97c-.19.72-.7 1.62-1.04 2.18A12 12 0 1 0 12 0z"/>
                </svg>
              </a>
            </div>

            {/* Handwritten Floating Quote */}
            {cursiveQuote && (
              <div className="hidden md:block transform rotate-2">
                <span className="font-['Caveat',cursive] text-lg sm:text-xl font-bold text-[#F25129]">
                  {cursiveQuote}
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Bottom Bar: Copyright & Legal */}
        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <div className="text-center sm:text-left">
            {copyrightText}
          </div>
          <div className="flex items-center gap-4">
            <Link to="/community-guidelines" className="hover:text-slate-600 transition-colors">
              Privacy Policy
            </Link>
            <span>|</span>
            <Link to="/community-guidelines" className="hover:text-slate-600 transition-colors">
              Terms of Service
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default Footer;
