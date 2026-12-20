import React from 'react';
import { Logo } from '@/components/Logo';
import { motion } from 'framer-motion';

export function AppLoader() {
  return (
    <motion.div
      initial={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.4 }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-background px-4"
    >
      <div className="relative flex flex-col items-center justify-center">
        {/* Rotating Arc Spinner matching Sandja style */}
        <motion.div
          animate={{ rotate: 360 }}
          transition={{ repeat: Infinity, duration: 1.2, ease: "linear" }}
          className="absolute -inset-10 rounded-full border-2 border-primary/25 border-t-primary pointer-events-none shadow-sm"
        />
        
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.5 }}
          className="p-6"
        >
          <Logo className="h-16 w-auto object-contain" />
        </motion.div>
      </div>
    </motion.div>
  );
}
