/**
 * 高级功能守卫服务
 * 单例模式，管理高级功能的访问控制
 */

import { writable, get, type Writable } from 'svelte/store';
import { licenseManager } from '../../utils/licenseManager';
import type { EffectiveLicenseState, LicenseInfo, LicensedProduct } from '../../types/license';
import { LICENSED_PRODUCTS, resolveEffectiveLicenseState } from '../../utils/license-state';
import {
  classifyLicenseValidationError,
  pickPreferredLicenseValidationIssue,
  type LicenseValidationIssue,
} from '../../utils/license-validation-issue';
import { resolveProductOfflineAvailableExpiresAtMs } from '../../utils/license-validation-lease';
import { i18n } from '../../utils/i18n';

/**
 * Exam premium feature IDs (subset of Weave series product surface).
 */
export const PREMIUM_FEATURES = {
  QUESTION_BANK: 'question-bank',
  DOCUMENT_QUIZ: 'document-quiz',
  OFFICIAL_API: 'official-api',
  STUDY_SOURCE_INFO: 'study-source-info',
} as const;

/**
 * 功能元数据（图标等非文案字段）
 */
export const FEATURE_METADATA: Record<string, {
  icon?: string;
}> = {
  [PREMIUM_FEATURES.QUESTION_BANK]: { icon: 'clipboard-list' },
  [PREMIUM_FEATURES.DOCUMENT_QUIZ]: { icon: 'clipboard-check' },
  [PREMIUM_FEATURES.OFFICIAL_API]: { icon: 'code' },
  [PREMIUM_FEATURES.STUDY_SOURCE_INFO]: { icon: 'file-text' },
};

export function toPremiumFeatureTranslationId(featureId: string): string {
  return featureId.replace(/-([a-z])/g, (_, char: string) => char.toUpperCase());
}

export function resolveFeatureMetadata(featureId: string): {
  name: string;
  description: string;
  icon?: string;
} {
  const translationId = toPremiumFeatureTranslationId(featureId);
  const nameKey = `premium.features.${translationId}.name`;
  const descriptionKey = `premium.features.${translationId}.description`;
  return {
    name: i18n.hasTranslation(nameKey) ? i18n.t(nameKey) : featureId,
    description: i18n.hasTranslation(descriptionKey) ? i18n.t(descriptionKey) : '',
    icon: FEATURE_METADATA[featureId]?.icon,
  };
}

/**
 * 拆分后的 Exam 整体为高级功能；设置页仍可打开以完成激活。
 * 学习来源信息栏随考试会话可用，但不作为免激活入口。
 */
export const FREE_FEATURE_IDS = new Set<string>([]);

export interface PremiumFeatureAccessContext {
  page?: string;
  isMobile?: boolean;
}

export function isLimitedTimeOpenFeature(
  _featureId: string,
  _context?: PremiumFeatureAccessContext
): boolean {
  return false;
}

/**
 * 高级功能守卫类
 * 单例模式，管理许可证验证和功能访问控制
 */
export class PremiumFeatureGuard {
  private static instance: PremiumFeatureGuard;
  private currentProduct: LicensedProduct = LICENSED_PRODUCTS.EXAM;
  private localLicenses: LicenseInfo[] = [];
  private inheritedLicenses: LicenseInfo[] = [];
  private effectiveState: EffectiveLicenseState = resolveEffectiveLicenseState({
    product: LICENSED_PRODUCTS.EXAM,
  });
  
  /**
   * 高级版状态 Store
   * 用于响应式更新UI
   */
  public isPremiumActive: Writable<boolean>;

  /**
   * True while cloud/local license validation is in flight.
   */
  public isLicenseVerificationPending: Writable<boolean>;

  /**
   * Last runtime validation failure when a candidate exists but premium is inactive.
   */
  public lastValidationIssue: Writable<LicenseValidationIssue | null>;

  /**
   * 是否显示高级功能预览入口
   * 兼容新版 UI 的公开分支降级实现
   */
  public premiumFeaturesPreviewEnabled: Writable<boolean>;

  /**
   * Soft-offline “available offline” window end (ms). Null when fully online or inactive.
   */
  public offlineGraceExpiresAtMs: Writable<number | null>;
  
  /**
   * 验证缓存
   * 避免频繁验证许可证
   */
  private validationCache: {
    isValid: boolean;
    timestamp: number;
  } | null = null;
  
  /**
   * 缓存有效期：5分钟
   */
  private readonly CACHE_DURATION = 5 * 60 * 1000;

  /** Guards concurrent updateLicenseState completions. */
  private licenseStateEpoch = 0;

  /**
   * 私有构造函数，确保单例
   */
  private constructor() {
    this.isPremiumActive = writable(false);
    this.isLicenseVerificationPending = writable(false);
    this.lastValidationIssue = writable(null);
    // 与 DEFAULT_SETTINGS 一致：默认开启高级功能预览
    this.premiumFeaturesPreviewEnabled = writable(true);
    this.offlineGraceExpiresAtMs = writable(null);
  }

  /**
   * 获取单例实例
   */
  static getInstance(): PremiumFeatureGuard {
    if (!PremiumFeatureGuard.instance) {
      PremiumFeatureGuard.instance = new PremiumFeatureGuard();
    }
    return PremiumFeatureGuard.instance;
  }

  private applyEffectiveState(
    effectiveState: EffectiveLicenseState,
    issue: LicenseValidationIssue | null = null,
    offlineGraceExpiresAtMs?: number | null
  ): void {
    this.effectiveState = effectiveState;
    this.isPremiumActive.set(effectiveState.isPremiumActive);
    this.lastValidationIssue.set(effectiveState.isPremiumActive ? null : issue);
    if (offlineGraceExpiresAtMs !== undefined) {
      this.offlineGraceExpiresAtMs.set(
        effectiveState.isPremiumActive ? offlineGraceExpiresAtMs : null
      );
    } else if (!effectiveState.isPremiumActive) {
      this.offlineGraceExpiresAtMs.set(null);
    }
  }

  getCandidateEffectiveState(): EffectiveLicenseState {
    return resolveEffectiveLicenseState({
      product: this.currentProduct,
      localLicenses: this.localLicenses,
      inheritedLicenses: this.inheritedLicenses,
    });
  }

  getLastValidationIssue(): LicenseValidationIssue | null {
    return get(this.lastValidationIssue);
  }

  /**
   * Seed product / license candidates without cloud I/O.
   */
  seedForProduct(input: {
    product: LicensedProduct;
    localLicenses?: LicenseInfo[];
    inheritedLicenses?: LicenseInfo[];
  }): void {
    this.licenseStateEpoch++;
    this.clearCache();
    this.currentProduct = input.product;
    this.localLicenses = input.localLicenses ?? [];
    this.inheritedLicenses = input.inheritedLicenses ?? [];
    this.effectiveState = resolveEffectiveLicenseState({
      product: this.currentProduct,
    });
    this.isPremiumActive.set(false);
    this.lastValidationIssue.set(null);
    this.offlineGraceExpiresAtMs.set(null);
    const hasCandidate =
      this.localLicenses.some((license) => license.isActivated) ||
      this.inheritedLicenses.some((license) => license.isActivated);
    this.isLicenseVerificationPending.set(hasCandidate);
  }

  /**
   * 初始化守卫
   */
  async initializeForProduct(
    input: {
      product: LicensedProduct;
      localLicenses?: LicenseInfo[];
      inheritedLicenses?: LicenseInfo[];
    },
    options?: {
      /** 默认 true；启动对账后可跳过，避免同一批许可证重复云端校验 */
      revalidate?: boolean;
    }
  ): Promise<void> {
    if (options?.revalidate === false) {
      this.applyResolvedLicenses({
        product: input.product,
        localLicenses: input.localLicenses,
        inheritedLicenses: input.inheritedLicenses,
      });
      return;
    }
    this.seedForProduct(input);
    await this.updateLicenseState({
      product: input.product,
      localLicenses: input.localLicenses,
      inheritedLicenses: input.inheritedLicenses,
    });
  }

  /**
   * 更新许可证状态（会重新校验；本地状态已对齐时请用 applyResolvedLicenses）
   */
  async updateLicenseState(input: {
    product?: LicensedProduct;
    localLicenses?: LicenseInfo[];
    inheritedLicenses?: LicenseInfo[];
    forceCloudValidation?: boolean;
  }): Promise<void> {
    const epoch = ++this.licenseStateEpoch;
    this.clearCache();
    this.currentProduct = input.product ?? this.currentProduct;
    this.localLicenses = input.localLicenses ?? this.localLicenses;
    this.inheritedLicenses = input.inheritedLicenses ?? this.inheritedLicenses;
    this.isLicenseVerificationPending.set(true);
    try {
      const { effectiveState, issue, offlineGraceExpiresAtMs } = await this.validateLicenseState({
        forceCloudValidation: input.forceCloudValidation === true,
      });
      if (epoch !== this.licenseStateEpoch) {
        return;
      }
      this.applyEffectiveState(effectiveState, issue, offlineGraceExpiresAtMs);
    } finally {
      if (epoch === this.licenseStateEpoch) {
        this.isLicenseVerificationPending.set(false);
      }
    }
  }

  /**
   * 应用已对齐的本地许可证状态，不再重复云端校验。
   * 用于激活成功、吊销保留凭证、saveSettings、启动对账之后。
   */
  applyResolvedLicenses(input: {
    product?: LicensedProduct;
    localLicenses?: LicenseInfo[];
    inheritedLicenses?: LicenseInfo[];
    offlineGraceExpiresAtMs?: number | null;
  }): EffectiveLicenseState {
    this.licenseStateEpoch++;
    this.clearCache();
    this.currentProduct = input.product ?? this.currentProduct;
    this.localLicenses = input.localLicenses ?? this.localLicenses;
    this.inheritedLicenses = input.inheritedLicenses ?? this.inheritedLicenses;
    const effectiveState = resolveEffectiveLicenseState({
      product: this.currentProduct,
      localLicenses: this.localLicenses,
      inheritedLicenses: this.inheritedLicenses,
    });
    const provisionalOfflineGraceExpiresAtMs =
      input.offlineGraceExpiresAtMs !== undefined
        ? input.offlineGraceExpiresAtMs
        : this.resolveProvisionalOfflineGraceExpiresAtMs(effectiveState);
    this.applyEffectiveState(effectiveState, null, provisionalOfflineGraceExpiresAtMs);
    this.isLicenseVerificationPending.set(false);
    this.validationCache = {
      isValid: effectiveState.isPremiumActive,
      timestamp: Date.now(),
    };
    return effectiveState;
  }

  /**
   * After restart, keep showing “offline available” when a license still needs online
   * reconcile — do not look fully online until cloud OK clears the persisted flag.
   */
  private resolveProvisionalOfflineGraceExpiresAtMs(
    effectiveState: EffectiveLicenseState
  ): number | null {
    if (!effectiveState.isPremiumActive) {
      return null;
    }
    const awaiting = [...effectiveState.localLicenses, ...effectiveState.inheritedLicenses].find(
      (license) =>
        license.isActivated &&
        Boolean(license.cloudSync?.needsOnlineReconcile || license.cloudSync?.status === "pending")
    );
    if (!awaiting) {
      return null;
    }
    return resolveProductOfflineAvailableExpiresAtMs(awaiting);
  }

  getEffectiveState(): EffectiveLicenseState {
    return this.effectiveState;
  }

  /**
   * 设置是否显示高级功能预览入口
   */
  setPremiumFeaturesPreview(enabled: boolean): void {
    this.premiumFeaturesPreviewEnabled.set(enabled);
  }

  /**
   * 判断一个功能是否属于高级功能
   */
  isPremiumFeature(featureId: string): boolean {
    if (FREE_FEATURE_IDS.has(featureId)) {
      return false;
    }

    const premiumFeatureIds = Object.values(PREMIUM_FEATURES) as string[];
    return premiumFeatureIds.includes(featureId);
  }

  /**
   * 判断当前 UI 是否应该展示某个功能入口。
   * 已激活始终展示；限时开放在对应页面始终展示；其余未激活用户仅在开启预览时展示。
   */
  shouldShowFeatureEntry(
    featureId: string,
    options?: {
      isPremium?: boolean;
      showPremiumPreview?: boolean;
    },
    context?: PremiumFeatureAccessContext
  ): boolean {
    if (!this.isPremiumFeature(featureId)) {
      return true;
    }

    // 限时开放：未激活也始终展示入口（不受「高级功能预览」开关影响）
    if (isLimitedTimeOpenFeature(featureId, context)) {
      return true;
    }

    const isPremium = options?.isPremium ?? get(this.isPremiumActive);
    if (isPremium) {
      return true;
    }

    const showPremiumPreview =
      options?.showPremiumPreview ?? get(this.premiumFeaturesPreviewEnabled);
    return showPremiumPreview;
  }

  /**
   * 检查是否可以使用某个功能
   * @param featureId 功能ID
   * @returns true表示可以使用
   */
  canUseFeature(featureId: string, _context?: PremiumFeatureAccessContext): boolean {
    // Exam 整体为高级能力：除明确免费 ID 外，未激活一律不可用
    if (FREE_FEATURE_IDS.has(featureId)) {
      return true;
    }
    return get(this.isPremiumActive);
  }

  /**
   * 检查功能是否受限（canUseFeature的反向）
   */
  isFeatureRestricted(featureId: string, context?: PremiumFeatureAccessContext): boolean {
    return !this.canUseFeature(featureId, context);
  }

  canUseAnyFeature(featureIds: string[], context?: PremiumFeatureAccessContext): boolean {
    return featureIds.some((featureId) => this.canUseFeature(featureId, context));
  }

  shouldShowAnyFeatureEntry(
    featureIds: string[],
    options?: {
      isPremium?: boolean;
      showPremiumPreview?: boolean;
    },
    context?: PremiumFeatureAccessContext
  ): boolean {
    return featureIds.some((featureId) => this.shouldShowFeatureEntry(featureId, options, context));
  }

  getAnyFeatureEntryTitle(
    baseTitle: string,
    featureIds: string[],
    context?: PremiumFeatureAccessContext
  ): string {
    if (get(this.isPremiumActive)) {
      return baseTitle;
    }

    if (featureIds.some((featureId) => isLimitedTimeOpenFeature(featureId, context))) {
      return this.formatLimitedTimeOpenEntryTitle(baseTitle);
    }

    return this.canUseAnyFeature(featureIds, context) ? baseTitle : this.formatPremiumEntryTitle(baseTitle);
  }

  getFeatureEntryTitle(
    baseTitle: string,
    featureId: string,
    context?: PremiumFeatureAccessContext
  ): string {
    if (get(this.isPremiumActive)) {
      return baseTitle;
    }

    if (isLimitedTimeOpenFeature(featureId, context)) {
      return this.formatLimitedTimeOpenEntryTitle(baseTitle);
    }

    return this.canUseFeature(featureId, context) ? baseTitle : this.formatPremiumEntryTitle(baseTitle);
  }

  private formatPremiumEntryTitle(baseTitle: string): string {
    const suffix = i18n.hasTranslation('premium.entryTitlePremiumSuffix')
      ? i18n.t('premium.entryTitlePremiumSuffix')
      : ' (Premium)';
    return `${baseTitle}${suffix}`;
  }

  private formatLimitedTimeOpenEntryTitle(baseTitle: string): string {
    const suffix = i18n.hasTranslation('premium.entryTitleLimitedTimeSuffix')
      ? i18n.t('premium.entryTitleLimitedTimeSuffix')
      : ' (Limited-time access)';
    return `${baseTitle}${suffix}`;
  }

  /**
   * 验证许可证
   * 使用缓存优化性能；失败时不就地吊销，留给设置页显示验证问题相位。
   * 硬失败吊销仍走 reconcilePluginLicenses / revokePluginActivationKeepingCredentials。
   */
  private async validateLicenseState(options?: {
    forceCloudValidation?: boolean;
  }): Promise<{
    effectiveState: EffectiveLicenseState;
    issue: LicenseValidationIssue | null;
    offlineGraceExpiresAtMs?: number | null;
  }> {
    if (!options?.forceCloudValidation && this.validationCache) {
      const now = Date.now();
      if (now - this.validationCache.timestamp < this.CACHE_DURATION) {
        return {
          effectiveState: this.effectiveState,
          issue: get(this.lastValidationIssue),
        };
      }
    }

    const issues: LicenseValidationIssue[] = [];
    const validatedLocalLicenses: LicenseInfo[] = [];
    let offlineGraceExpiresAtMs: number | null | undefined = undefined;

    const absorbOfflineGrace = (value: number | null | undefined): void => {
      if (value === undefined) {
        return;
      }
      if (value === null) {
        offlineGraceExpiresAtMs = null;
        return;
      }
      if (offlineGraceExpiresAtMs === null) {
        return;
      }
      offlineGraceExpiresAtMs =
        typeof offlineGraceExpiresAtMs === 'number'
          ? Math.min(offlineGraceExpiresAtMs, value)
          : value;
    };

    for (const license of this.localLicenses) {
      const validation = await licenseManager.validateCurrentLicense(license, {
        targetProduct: this.currentProduct,
        forceCloudValidation: options?.forceCloudValidation === true,
      });
      if (validation.isValid) {
        validatedLocalLicenses.push(license);
        absorbOfflineGrace(validation.offlineGraceExpiresAtMs);
      } else if (license.isActivated) {
        issues.push(classifyLicenseValidationError(validation.error));
        absorbOfflineGrace(validation.offlineGraceExpiresAtMs);
      }
    }

    const validatedInheritedLicenses: LicenseInfo[] = [];
    for (const license of this.inheritedLicenses) {
      const validation = await licenseManager.validateCurrentLicense(license, {
        targetProduct: this.currentProduct,
        forceCloudValidation: options?.forceCloudValidation === true,
      });
      if (validation.isValid) {
        validatedInheritedLicenses.push(license);
        absorbOfflineGrace(validation.offlineGraceExpiresAtMs);
      } else if (license.isActivated) {
        issues.push(classifyLicenseValidationError(validation.error));
        absorbOfflineGrace(validation.offlineGraceExpiresAtMs);
      }
    }

    const effectiveState = resolveEffectiveLicenseState({
      product: this.currentProduct,
      localLicenses: validatedLocalLicenses,
      inheritedLicenses: validatedInheritedLicenses,
    });

    this.validationCache = {
      isValid: effectiveState.isPremiumActive,
      timestamp: Date.now(),
    };

    const candidateActive = resolveEffectiveLicenseState({
      product: this.currentProduct,
      localLicenses: this.localLicenses,
      inheritedLicenses: this.inheritedLicenses,
    }).isPremiumActive;

    return {
      effectiveState,
      issue:
        effectiveState.isPremiumActive || !candidateActive
          ? null
          : pickPreferredLicenseValidationIssue(issues),
      ...(offlineGraceExpiresAtMs !== undefined ? { offlineGraceExpiresAtMs } : {}),
    };
  }

  /**
   * 清除验证缓存
   */
  private clearCache(): void {
    this.validationCache = null;
  }
}

/**
 * 默认导出单例实例获取方法
 */
export default PremiumFeatureGuard;
