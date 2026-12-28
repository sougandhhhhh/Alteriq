/*
 * From Uiverse.io by RiccardoRapelli - https://uiverse.io/RiccardoRapelli/jolly-chicken-91
 * MIT License, Copyright (c) RiccardoRapelli (Riccardo Rapelli)
 */
"use client";

import React from "react";
import styles from "./ThemeSwitch.module.css";

interface ThemeSwitchProps {
  checked: boolean;
  onChange: () => void;
}

const STAR_PATH =
  "M 0 10 C 10 10,10 10 ,0 10 C 10 10 , 10 10 , 10 20 C 10 10 , 10 10 , 20 10 C 10 10 , 10 10 , 10 0 C 10 10,10 10 ,0 10 Z";

export default function ThemeSwitch({ checked, onChange }: ThemeSwitchProps) {
  return (
    <label className={styles.switch} title="Toggle theme">
      <input
        type="checkbox"
        checked={checked}
        onChange={onChange}
        aria-label="Toggle theme"
        className={styles.input}
      />
      <div className={styles.slider}>
        <div className={styles.sunMoon}>
          <svg className={`${styles.moonDot} ${styles.moonDot1}`} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg className={`${styles.moonDot} ${styles.moonDot2}`} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg className={`${styles.moonDot} ${styles.moonDot3}`} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="50" />
          </svg>

          <svg className={styles.lightRay1} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg className={styles.lightRay2} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg className={styles.lightRay3} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="50" />
          </svg>

          <svg className={`${styles.cloudDark} ${styles.cloud1}`} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg className={`${styles.cloudDark} ${styles.cloud2}`} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg className={`${styles.cloudDark} ${styles.cloud3}`} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg className={`${styles.cloudLight} ${styles.cloud4}`} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg className={`${styles.cloudLight} ${styles.cloud5}`} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="50" />
          </svg>
          <svg className={`${styles.cloudLight} ${styles.cloud6}`} viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="50" />
          </svg>
        </div>

        <div className={styles.stars}>
          <svg className={`${styles.star} ${styles.star1}`} viewBox="0 0 20 20" aria-hidden="true">
            <path d={STAR_PATH} />
          </svg>
          <svg className={`${styles.star} ${styles.star2}`} viewBox="0 0 20 20" aria-hidden="true">
            <path d={STAR_PATH} />
          </svg>
          <svg className={`${styles.star} ${styles.star3}`} viewBox="0 0 20 20" aria-hidden="true">
            <path d={STAR_PATH} />
          </svg>
          <svg className={`${styles.star} ${styles.star4}`} viewBox="0 0 20 20" aria-hidden="true">
            <path d={STAR_PATH} />
          </svg>
        </div>
      </div>
    </label>
  );
}
