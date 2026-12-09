import type {
  AnalyticsHistoryResponse,
  AnalyticsOverviewResponse,
  ApiErrorResponse,
  ClustersResponse,
  ComplexityResponse,
  ErrorCode,
  ExperimentCreateRequest,
  ExperimentCreateResponse,
  ExperimentDetailResponse,
  ExperimentListResponse,
  FeatureImportanceResponse,
  HealthResponse,
  ImageAnalyzeResponse,
  MissingDistributionResponse,
  PredictRequest,
  PredictResponse,
  ReportFormat,
  SchemaResponse,
  SupportedClassesResponse,
  ValidateRequest,
  ValidateResponse,
} from "./types";

const API_BASE = "/api";

export class ApiClientError extends Error {
  readonly code: ErrorCode | "NETWORK_ERROR" | "UNKNOWN_ERROR";
  readonly status: number;
  readonly details?: unknown;

  constructor(
    message: string,
    code: ErrorCode | "NETWORK_ERROR" | "UNKNOWN_ERROR",
    status: number,
    details?: unknown
  ) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  const contentType = response.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    try {
      const payload = (await response.json()) as Partial<ApiErrorResponse>;
      if (payload?.error?.code && payload?.error?.message) {
        return new ApiClientError(
          payload.error.message,
          payload.error.code,
          response.status,
          payload.error.details
        );
      }
    } catch {
      // Fall through to generic status error
    }
  }
  const text = await response.text().catch(() => "");
  return new ApiClientError(
    text || `Request failed with HTTP ${response.status}`,
    "UNKNOWN_ERROR",
    response.status
  );
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, init);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unable to reach the AgriSense backend";
    throw new ApiClientError(message, "NETWORK_ERROR", 0);
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as T;
}

export const apiClient = {
  getHealth(): Promise<HealthResponse> {
    return requestJson<HealthResponse>("/health");
  },

  getSchema(): Promise<SchemaResponse> {
    return requestJson<SchemaResponse>("/schema");
  },

  validateFields(payload: ValidateRequest): Promise<ValidateResponse> {
    return requestJson<ValidateResponse>("/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  predictCrop(payload: PredictRequest): Promise<PredictResponse> {
    return requestJson<PredictResponse>("/predict", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  analyzeImage(file: File): Promise<ImageAnalyzeResponse> {
    const formData = new FormData();
    formData.append("file", file);
    return requestJson<ImageAnalyzeResponse>("/image/analyze", {
      method: "POST",
      body: formData,
    });
  },

  getSupportedImageClasses(): Promise<SupportedClassesResponse> {
    return requestJson<SupportedClassesResponse>("/image/supported-classes");
  },

  createExperiment(
    payload: ExperimentCreateRequest
  ): Promise<ExperimentCreateResponse> {
    return requestJson<ExperimentCreateResponse>("/experiments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  listExperiments(): Promise<ExperimentListResponse> {
    return requestJson<ExperimentListResponse>("/experiments");
  },

  getExperiment(experimentId: string): Promise<ExperimentDetailResponse> {
    return requestJson<ExperimentDetailResponse>(
      `/experiments/${encodeURIComponent(experimentId)}`
    );
  },

  getExperimentReportUrl(experimentId: string, format: ReportFormat): string {
    return `${API_BASE}/experiments/${encodeURIComponent(
      experimentId
    )}/report?format=${encodeURIComponent(format)}`;
  },

  async downloadExperimentReport(
    experimentId: string,
    format: ReportFormat
  ): Promise<void> {
    const url = apiClient.getExperimentReportUrl(experimentId, format);
    let response: Response;
    try {
      response = await fetch(url);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to download report";
      throw new ApiClientError(message, "NETWORK_ERROR", 0);
    }
    if (!response.ok) {
      throw await parseErrorResponse(response);
    }

    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl;
    link.download = `agrisense_${experimentId}.${format}`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(objectUrl);
  },

  getAnalyticsOverview(): Promise<AnalyticsOverviewResponse> {
    return requestJson<AnalyticsOverviewResponse>("/analytics/overview");
  },

  getAnalyticsHistory(limit = 25): Promise<AnalyticsHistoryResponse> {
    return requestJson<AnalyticsHistoryResponse>(
      `/analytics/history?limit=${encodeURIComponent(limit)}`
    );
  },

  getFeatureImportance(): Promise<FeatureImportanceResponse> {
    return requestJson<FeatureImportanceResponse>("/analytics/feature-importance");
  },

  getClusters(): Promise<ClustersResponse> {
    return requestJson<ClustersResponse>("/analytics/clusters");
  },

  getMissingDistribution(): Promise<MissingDistributionResponse> {
    return requestJson<MissingDistributionResponse>(
      "/analytics/missing-distribution"
    );
  },

  getComplexity(): Promise<ComplexityResponse> {
    return requestJson<ComplexityResponse>("/analytics/complexity");
  },
};
