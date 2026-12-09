import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { apiClient } from "../api/client";
import type {
  ExperimentCreateRequest,
  ExperimentDetailResponse,
  ExperimentListResponse,
  PredictRequest,
  ValidateRequest,
} from "../api/types";

export const queryKeys = {
  health: ["health"] as const,
  schema: ["schema"] as const,
  supportedImageClasses: ["image", "supported-classes"] as const,
  experiments: ["experiments"] as const,
  experiment: (id: string) => ["experiments", id] as const,
  analyticsOverview: ["analytics", "overview"] as const,
  analyticsHistory: (limit: number) => ["analytics", "history", limit] as const,
  featureImportance: ["analytics", "feature-importance"] as const,
  clusters: ["analytics", "clusters"] as const,
  missingDistribution: ["analytics", "missing-distribution"] as const,
  complexity: ["analytics", "complexity"] as const,
};

export function useHealth() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: () => apiClient.getHealth(),
    refetchInterval: 30_000,
    retry: 1,
  });
}

export function useSchema() {
  return useQuery({
    queryKey: queryKeys.schema,
    queryFn: () => apiClient.getSchema(),
    staleTime: 5 * 60_000,
  });
}

export function useSupportedImageClasses(enabled = false) {
  return useQuery({
    queryKey: queryKeys.supportedImageClasses,
    queryFn: () => apiClient.getSupportedImageClasses(),
    enabled,
    staleTime: 10 * 60_000,
  });
}

export function useExperiments() {
  return useQuery({
    queryKey: queryKeys.experiments,
    queryFn: () => apiClient.listExperiments(),
    refetchInterval: (query) => {
      const data = query.state.data as ExperimentListResponse | undefined;
      const hasActive = data?.experiments.some(
        (exp) => exp.status === "queued" || exp.status === "running"
      );
      return hasActive ? 2000 : false;
    },
  });
}

export function useExperiment(experimentId: string | null | undefined) {
  const queryClient = useQueryClient();
  const prevStatusRef = useRef<string | undefined>(undefined);

  const query = useQuery({
    queryKey: queryKeys.experiment(experimentId ?? ""),
    queryFn: () => apiClient.getExperiment(experimentId!),
    enabled: Boolean(experimentId),
    refetchInterval: (q) => {
      const data = q.state.data as ExperimentDetailResponse | undefined;
      if (!data) return 1500;
      return data.status === "queued" || data.status === "running"
        ? 1500
        : false;
    },
  });

  useEffect(() => {
    const status = query.data?.status;
    if (
      prevStatusRef.current &&
      (prevStatusRef.current === "queued" || prevStatusRef.current === "running") &&
      (status === "completed" || status === "failed")
    ) {
      void queryClient.invalidateQueries({ queryKey: queryKeys.experiments });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.analyticsOverview,
      });
      void queryClient.invalidateQueries({ queryKey: queryKeys.complexity });
    }
    prevStatusRef.current = status;
  }, [query.data?.status, queryClient]);

  return query;
}

export function useValidateMutation() {
  return useMutation({
    mutationFn: (payload: ValidateRequest) => apiClient.validateFields(payload),
  });
}

export function usePredictMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: PredictRequest) => apiClient.predictCrop(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.analyticsOverview,
      });
      void queryClient.invalidateQueries({
        queryKey: ["analytics", "history"],
      });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.missingDistribution,
      });
    },
  });
}

export function useAnalyzeImageMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => apiClient.analyzeImage(file),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: queryKeys.analyticsOverview,
      });
      void queryClient.invalidateQueries({
        queryKey: ["analytics", "history"],
      });
    },
  });
}

export function useCreateExperimentMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: ExperimentCreateRequest) =>
      apiClient.createExperiment(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.experiments });
      void queryClient.invalidateQueries({
        queryKey: queryKeys.analyticsOverview,
      });
    },
  });
}

export function useAnalyticsOverview() {
  return useQuery({
    queryKey: queryKeys.analyticsOverview,
    queryFn: () => apiClient.getAnalyticsOverview(),
  });
}

export function useAnalyticsHistory(limit = 25) {
  return useQuery({
    queryKey: queryKeys.analyticsHistory(limit),
    queryFn: () => apiClient.getAnalyticsHistory(limit),
  });
}

export function useFeatureImportance() {
  return useQuery({
    queryKey: queryKeys.featureImportance,
    queryFn: () => apiClient.getFeatureImportance(),
  });
}

export function useClusters() {
  return useQuery({
    queryKey: queryKeys.clusters,
    queryFn: () => apiClient.getClusters(),
  });
}

export function useMissingDistribution() {
  return useQuery({
    queryKey: queryKeys.missingDistribution,
    queryFn: () => apiClient.getMissingDistribution(),
  });
}

export function useComplexity() {
  return useQuery({
    queryKey: queryKeys.complexity,
    queryFn: () => apiClient.getComplexity(),
  });
}
