// CloudWatch monitoring and alerting infrastructure
// Configures alarms, dashboards, and log groups for system monitoring

import * as cdk from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cloudwatchActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as snsSubscriptions from 'aws-cdk-lib/aws-sns-subscriptions';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';

import { EnvironmentConfig } from '../../config/environment-config';

export interface MonitoringStackProps extends cdk.StackProps {
  environment: string;
  config: EnvironmentConfig;
  lambdaFunctions: { [key: string]: lambda.Function };
  stepFunctions?: { [key: string]: any };
}

export class MonitoringStack extends cdk.Stack {
  public readonly alarmTopic: sns.Topic;
  public readonly dashboard: cloudwatch.Dashboard;

  constructor(scope: Construct, id: string, props: MonitoringStackProps) {
    super(scope, id, props);

    const { environment, config, lambdaFunctions, stepFunctions } = props;

    // SNS Topic for alerts
    this.alarmTopic = new sns.Topic(this, 'AlarmTopic', {
      topicName: `ai-receipt-${environment}-alarms`,
      displayName: 'AI Receipt Processing Demo Alarms'
    });

    // Email subscription for alerts
    if (config.monitoringConfig?.alertEmail) {
      this.alarmTopic.addSubscription(
        new snsSubscriptions.EmailSubscription(config.monitoringConfig.alertEmail)
      );
    }

    // Create log groups for Lambda functions
    this.createLogGroups(lambdaFunctions, environment);

    // Create CloudWatch alarms
    this.createLambdaAlarms(lambdaFunctions, environment);
    this.createStepFunctionsAlarms(environment);
    this.createBusinessMetricAlarms(environment);
    this.createSecurityAlarms(environment);
    this.createErrorRecoveryAlarms(environment);

    // Create CloudWatch dashboard
    this.dashboard = this.createDashboard(lambdaFunctions, environment);

    // Output important resources
    new cdk.CfnOutput(this, 'AlarmTopicArn', {
      value: this.alarmTopic.topicArn,
      description: 'SNS Topic ARN for CloudWatch alarms'
    });

    new cdk.CfnOutput(this, 'DashboardUrl', {
      value: `https://${this.region}.console.aws.amazon.com/cloudwatch/home?region=${this.region}#dashboards:name=${this.dashboard.dashboardName}`,
      description: 'CloudWatch Dashboard URL'
    });
  }

  private createLogGroups(lambdaFunctions: { [key: string]: lambda.Function }, environment: string) {
    Object.entries(lambdaFunctions).forEach(([name, func]) => {
      new logs.LogGroup(this, `${name}LogGroup`, {
        logGroupName: `/aws/lambda/${func.functionName}`,
        retention: environment === 'production' ? logs.RetentionDays.ONE_MONTH : logs.RetentionDays.ONE_WEEK,
        removalPolicy: environment === 'production' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY
      });
    });

    // Application log group
    new logs.LogGroup(this, 'ApplicationLogGroup', {
      logGroupName: `/aws/lambda/ai-receipt-processing`,
      retention: environment === 'production' ? logs.RetentionDays.THREE_MONTHS : logs.RetentionDays.TWO_WEEKS,
      removalPolicy: environment === 'production' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY
    });
  }

  private createLambdaAlarms(lambdaFunctions: { [key: string]: lambda.Function }, environment: string) {
    Object.entries(lambdaFunctions).forEach(([name, func]) => {
      // Error count alarm
      const errorAlarm = new cloudwatch.Alarm(this, `${name}ErrorAlarm`, {
        alarmName: `irp-${environment}-${name}-errors`,
        alarmDescription: `High error count for ${name} function`,
        metric: func.metricErrors({
          period: cdk.Duration.minutes(5),
          statistic: 'Sum'
        }),
        threshold: environment === 'production' ? 5 : 10,
        evaluationPeriods: 2,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
      });

      errorAlarm.addAlarmAction(
        new cloudwatchActions.SnsAction(this.alarmTopic)
      );

      // Error rate alarm (percentage of invocations that fail)
      const errorRateAlarm = new cloudwatch.Alarm(this, `${name}ErrorRateAlarm`, {
        alarmName: `irp-${environment}-${name}-error-rate`,
        alarmDescription: `High error rate for ${name} function`,
        metric: new cloudwatch.MathExpression({
          expression: '(errors / invocations) * 100',
          usingMetrics: {
            errors: func.metricErrors({
              period: cdk.Duration.minutes(10),
              statistic: 'Sum'
            }),
            invocations: func.metricInvocations({
              period: cdk.Duration.minutes(10),
              statistic: 'Sum'
            })
          },
          period: cdk.Duration.minutes(10)
        }),
        threshold: environment === 'production' ? 10 : 20, // 10% error rate in prod, 20% in dev
        evaluationPeriods: 2,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
      });

      errorRateAlarm.addAlarmAction(
        new cloudwatchActions.SnsAction(this.alarmTopic)
      );

      // Duration alarm
      const durationThreshold = this.getDurationThreshold(name, environment);
      const durationAlarm = new cloudwatch.Alarm(this, `${name}DurationAlarm`, {
        alarmName: `irp-${environment}-${name}-duration`,
        alarmDescription: `High duration for ${name} function`,
        metric: func.metricDuration({
          period: cdk.Duration.minutes(5),
          statistic: 'Average'
        }),
        threshold: durationThreshold,
        evaluationPeriods: 3,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
      });

      durationAlarm.addAlarmAction(
        new cloudwatchActions.SnsAction(this.alarmTopic)
      );

      // P99 duration alarm for performance monitoring
      const p99DurationAlarm = new cloudwatch.Alarm(this, `${name}P99DurationAlarm`, {
        alarmName: `irp-${environment}-${name}-p99-duration`,
        alarmDescription: `High P99 duration for ${name} function`,
        metric: func.metricDuration({
          period: cdk.Duration.minutes(10),
          statistic: 'p99'
        }),
        threshold: durationThreshold * 2, // P99 should be within 2x average threshold
        evaluationPeriods: 2,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
      });

      p99DurationAlarm.addAlarmAction(
        new cloudwatchActions.SnsAction(this.alarmTopic)
      );

      // Throttle alarm
      const throttleAlarm = new cloudwatch.Alarm(this, `${name}ThrottleAlarm`, {
        alarmName: `irp-${environment}-${name}-throttles`,
        alarmDescription: `Throttling detected for ${name} function`,
        metric: func.metricThrottles({
          period: cdk.Duration.minutes(5),
          statistic: 'Sum'
        }),
        threshold: 1,
        evaluationPeriods: 1,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
      });

      throttleAlarm.addAlarmAction(
        new cloudwatchActions.SnsAction(this.alarmTopic)
      );

      // Cold start alarm for performance monitoring
      const coldStartAlarm = new cloudwatch.Alarm(this, `${name}ColdStartAlarm`, {
        alarmName: `irp-${environment}-${name}-cold-starts`,
        alarmDescription: `High cold start rate for ${name} function`,
        metric: new cloudwatch.Metric({
          namespace: 'IntelligentReceiptProcessing',
          metricName: 'ColdStarts',
          dimensionsMap: { FunctionName: func.functionName },
          period: cdk.Duration.minutes(15),
          statistic: 'Sum'
        }),
        threshold: environment === 'production' ? 10 : 20,
        evaluationPeriods: 2,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
      });

      coldStartAlarm.addAlarmAction(
        new cloudwatchActions.SnsAction(this.alarmTopic)
      );

      // Memory utilization alarm
      const memoryAlarm = new cloudwatch.Alarm(this, `${name}MemoryAlarm`, {
        alarmName: `irp-${environment}-${name}-memory`,
        alarmDescription: `High memory utilization for ${name} function`,
        metric: new cloudwatch.Metric({
          namespace: 'IntelligentReceiptProcessing',
          metricName: 'MemoryUtilization',
          dimensionsMap: { FunctionName: func.functionName },
          period: cdk.Duration.minutes(10),
          statistic: 'Average'
        }),
        threshold: 85, // 85% memory utilization
        evaluationPeriods: 3,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
      });

      memoryAlarm.addAlarmAction(
        new cloudwatchActions.SnsAction(this.alarmTopic)
      );

      // Composite alarm for overall Lambda function health
      const functionHealthAlarm = new cloudwatch.CompositeAlarm(this, `${name}HealthAlarm`, {
        alarmDescription: `Overall health check for ${name} function`,
        alarmRule: cloudwatch.AlarmRule.anyOf(
          cloudwatch.AlarmRule.fromAlarm(errorRateAlarm, cloudwatch.AlarmState.ALARM),
          cloudwatch.AlarmRule.fromAlarm(throttleAlarm, cloudwatch.AlarmState.ALARM),
          cloudwatch.AlarmRule.fromAlarm(memoryAlarm, cloudwatch.AlarmState.ALARM)
        )
      });

      functionHealthAlarm.addAlarmAction(
        new cloudwatchActions.SnsAction(this.alarmTopic)
      );
    });
  }

  private createStepFunctionsAlarms(environment: string) {
    const stateMachineArn = `arn:aws:states:${this.region}:${this.account}:stateMachine:irp-${environment}-receipt-processing-workflow`;
    
    // Step Functions execution failures
    const stepFunctionFailureAlarm = new cloudwatch.Alarm(this, 'StepFunctionFailureAlarm', {
      alarmName: `irp-${environment}-stepfunctions-failures`,
      alarmDescription: 'Step Functions execution failures',
      metric: new cloudwatch.Metric({
        namespace: 'AWS/States',
        metricName: 'ExecutionsFailed',
        dimensionsMap: { StateMachineArn: stateMachineArn },
        period: cdk.Duration.minutes(5),
        statistic: 'Sum'
      }),
      threshold: 1,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    stepFunctionFailureAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // High failure rate alarm (more than 20% failures in 15 minutes)
    const stepFunctionFailureRateAlarm = new cloudwatch.Alarm(this, 'StepFunctionFailureRateAlarm', {
      alarmName: `irp-${environment}-stepfunctions-failure-rate`,
      alarmDescription: 'High Step Functions failure rate detected',
      metric: new cloudwatch.MathExpression({
        expression: '(failed / started) * 100',
        usingMetrics: {
          failed: new cloudwatch.Metric({
            namespace: 'AWS/States',
            metricName: 'ExecutionsFailed',
            dimensionsMap: { StateMachineArn: stateMachineArn },
            period: cdk.Duration.minutes(15),
            statistic: 'Sum'
          }),
          started: new cloudwatch.Metric({
            namespace: 'AWS/States',
            metricName: 'ExecutionsStarted',
            dimensionsMap: { StateMachineArn: stateMachineArn },
            period: cdk.Duration.minutes(15),
            statistic: 'Sum'
          })
        },
        period: cdk.Duration.minutes(15)
      }),
      threshold: environment === 'production' ? 20 : 30, // 20% failure rate in prod, 30% in dev
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    stepFunctionFailureRateAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // Step Functions execution duration
    const stepFunctionDurationAlarm = new cloudwatch.Alarm(this, 'StepFunctionDurationAlarm', {
      alarmName: `irp-${environment}-stepfunctions-duration`,
      alarmDescription: 'Step Functions execution taking too long',
      metric: new cloudwatch.Metric({
        namespace: 'AWS/States',
        metricName: 'ExecutionTime',
        dimensionsMap: { StateMachineArn: stateMachineArn },
        period: cdk.Duration.minutes(5),
        statistic: 'Average'
      }),
      threshold: 600000, // 10 minutes in milliseconds
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    stepFunctionDurationAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // Step Functions throttling
    const stepFunctionThrottleAlarm = new cloudwatch.Alarm(this, 'StepFunctionThrottleAlarm', {
      alarmName: `irp-${environment}-stepfunctions-throttles`,
      alarmDescription: 'Step Functions executions being throttled',
      metric: new cloudwatch.Metric({
        namespace: 'AWS/States',
        metricName: 'ExecutionThrottled',
        dimensionsMap: { StateMachineArn: stateMachineArn },
        period: cdk.Duration.minutes(5),
        statistic: 'Sum'
      }),
      threshold: 1,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    stepFunctionThrottleAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // Step Functions aborted executions (manual stops or timeouts)
    const stepFunctionAbortedAlarm = new cloudwatch.Alarm(this, 'StepFunctionAbortedAlarm', {
      alarmName: `irp-${environment}-stepfunctions-aborted`,
      alarmDescription: 'Step Functions executions being aborted',
      metric: new cloudwatch.Metric({
        namespace: 'AWS/States',
        metricName: 'ExecutionsAborted',
        dimensionsMap: { StateMachineArn: stateMachineArn },
        period: cdk.Duration.minutes(10),
        statistic: 'Sum'
      }),
      threshold: 5,
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    stepFunctionAbortedAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // Step Functions timed out executions
    const stepFunctionTimedOutAlarm = new cloudwatch.Alarm(this, 'StepFunctionTimedOutAlarm', {
      alarmName: `irp-${environment}-stepfunctions-timeouts`,
      alarmDescription: 'Step Functions executions timing out',
      metric: new cloudwatch.Metric({
        namespace: 'AWS/States',
        metricName: 'ExecutionsTimedOut',
        dimensionsMap: { StateMachineArn: stateMachineArn },
        period: cdk.Duration.minutes(10),
        statistic: 'Sum'
      }),
      threshold: 1,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    stepFunctionTimedOutAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // Composite alarm for overall Step Functions health
    const stepFunctionHealthAlarm = new cloudwatch.CompositeAlarm(this, 'StepFunctionHealthAlarm', {
      alarmDescription: 'Overall Step Functions health check',
      alarmRule: cloudwatch.AlarmRule.anyOf(
        cloudwatch.AlarmRule.fromAlarm(stepFunctionFailureAlarm, cloudwatch.AlarmState.ALARM),
        cloudwatch.AlarmRule.fromAlarm(stepFunctionFailureRateAlarm, cloudwatch.AlarmState.ALARM),
        cloudwatch.AlarmRule.fromAlarm(stepFunctionThrottleAlarm, cloudwatch.AlarmState.ALARM),
        cloudwatch.AlarmRule.fromAlarm(stepFunctionTimedOutAlarm, cloudwatch.AlarmState.ALARM)
      )
    });

    stepFunctionHealthAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );
  }

  private createBusinessMetricAlarms(environment: string) {
    const namespace = 'IntelligentReceiptProcessing';

    // Receipt processing failure rate
    const receiptFailureAlarm = new cloudwatch.Alarm(this, 'ReceiptProcessingFailureAlarm', {
      alarmName: `irp-${environment}-receipt-processing-failures`,
      alarmDescription: 'High failure rate in receipt processing',
      metric: new cloudwatch.Metric({
        namespace,
        metricName: 'ReceiptsProcessed',
        dimensionsMap: { Status: 'failed' },
        period: cdk.Duration.minutes(10),
        statistic: 'Sum'
      }),
      threshold: environment === 'production' ? 10 : 20,
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    receiptFailureAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // Low OCR confidence alarm
    const lowConfidenceAlarm = new cloudwatch.Alarm(this, 'LowOCRConfidenceAlarm', {
      alarmName: `irp-${environment}-low-ocr-confidence`,
      alarmDescription: 'OCR confidence below acceptable threshold',
      metric: new cloudwatch.Metric({
        namespace,
        metricName: 'OCRConfidence',
        period: cdk.Duration.minutes(15),
        statistic: 'Average'
      }),
      threshold: 70, // 70% confidence threshold
      comparisonOperator: cloudwatch.ComparisonOperator.LESS_THAN_THRESHOLD,
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    lowConfidenceAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // API error rate alarm
    const apiErrorAlarm = new cloudwatch.Alarm(this, 'APIErrorRateAlarm', {
      alarmName: `irp-${environment}-api-error-rate`,
      alarmDescription: 'High API error rate detected',
      metric: new cloudwatch.MathExpression({
        expression: '(errors / requests) * 100',
        usingMetrics: {
          errors: new cloudwatch.Metric({
            namespace,
            metricName: 'APIRequests',
            dimensionsMap: { StatusCode: '5xx' },
            period: cdk.Duration.minutes(5),
            statistic: 'Sum'
          }),
          requests: new cloudwatch.Metric({
            namespace,
            metricName: 'APIRequests',
            period: cdk.Duration.minutes(5),
            statistic: 'Sum'
          })
        },
        period: cdk.Duration.minutes(5)
      }),
      threshold: environment === 'production' ? 5 : 10, // 5% error rate
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    apiErrorAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );
  }

  private createSecurityAlarms(environment: string) {
    const namespace = 'IntelligentReceiptProcessing';

    // Security events alarm
    const securityEventsAlarm = new cloudwatch.Alarm(this, 'SecurityEventsAlarm', {
      alarmName: `irp-${environment}-security-events`,
      alarmDescription: 'Security events detected',
      metric: new cloudwatch.Metric({
        namespace,
        metricName: 'SecurityEvents',
        period: cdk.Duration.minutes(5),
        statistic: 'Sum'
      }),
      threshold: 1,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    securityEventsAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // Failed authentication attempts
    const authFailureAlarm = new cloudwatch.Alarm(this, 'AuthenticationFailureAlarm', {
      alarmName: `irp-${environment}-auth-failures`,
      alarmDescription: 'High number of authentication failures',
      metric: new cloudwatch.Metric({
        namespace,
        metricName: 'AuthenticationAttempts',
        dimensionsMap: { Success: 'False' },
        period: cdk.Duration.minutes(10),
        statistic: 'Sum'
      }),
      threshold: environment === 'production' ? 20 : 50,
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    authFailureAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );
  }

  private createErrorRecoveryAlarms(environment: string) {
    const namespace = 'IntelligentReceiptProcessing';

    // High failure rate requiring recovery intervention
    const criticalFailureRateAlarm = new cloudwatch.Alarm(this, 'CriticalFailureRateAlarm', {
      alarmName: `irp-${environment}-critical-failure-rate`,
      alarmDescription: 'Critical failure rate requiring immediate recovery intervention',
      metric: new cloudwatch.MathExpression({
        expression: '(failed / total) * 100',
        usingMetrics: {
          failed: new cloudwatch.Metric({
            namespace,
            metricName: 'ReceiptsProcessed',
            dimensionsMap: { Status: 'failed' },
            period: cdk.Duration.minutes(30),
            statistic: 'Sum'
          }),
          total: new cloudwatch.Metric({
            namespace,
            metricName: 'ReceiptsProcessed',
            period: cdk.Duration.minutes(30),
            statistic: 'Sum'
          })
        },
        period: cdk.Duration.minutes(30)
      }),
      threshold: environment === 'production' ? 25 : 40, // 25% failure rate in prod, 40% in dev
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    criticalFailureRateAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // Error recovery operation failures
    const recoveryFailureAlarm = new cloudwatch.Alarm(this, 'RecoveryFailureAlarm', {
      alarmName: `irp-${environment}-recovery-failures`,
      alarmDescription: 'Error recovery operations are failing',
      metric: new cloudwatch.Metric({
        namespace,
        metricName: 'ErrorRecoveryFailure',
        period: cdk.Duration.minutes(15),
        statistic: 'Sum'
      }),
      threshold: 3,
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    recoveryFailureAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // Stale processing records accumulating
    const staleRecordsAlarm = new cloudwatch.Alarm(this, 'StaleRecordsAlarm', {
      alarmName: `irp-${environment}-stale-records`,
      alarmDescription: 'Too many stale processing records detected',
      metric: new cloudwatch.Metric({
        namespace,
        metricName: 'StaleRecordsFound',
        period: cdk.Duration.hours(1),
        statistic: 'Maximum'
      }),
      threshold: environment === 'production' ? 10 : 20,
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    staleRecordsAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // Data integrity issues
    const dataIntegrityAlarm = new cloudwatch.Alarm(this, 'DataIntegrityAlarm', {
      alarmName: `irp-${environment}-data-integrity-issues`,
      alarmDescription: 'Data integrity issues detected in receipt records',
      metric: new cloudwatch.Metric({
        namespace,
        metricName: 'DataIntegrityIssues',
        period: cdk.Duration.hours(1),
        statistic: 'Sum'
      }),
      threshold: 5,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    dataIntegrityAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // Retry exhaustion alarm (receipts that have exceeded max retries)
    const retryExhaustionAlarm = new cloudwatch.Alarm(this, 'RetryExhaustionAlarm', {
      alarmName: `irp-${environment}-retry-exhaustion`,
      alarmDescription: 'Receipts have exhausted all retry attempts',
      metric: new cloudwatch.Metric({
        namespace,
        metricName: 'RetryExhausted',
        period: cdk.Duration.hours(1),
        statistic: 'Sum'
      }),
      threshold: environment === 'production' ? 5 : 10,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    retryExhaustionAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );

    // Composite alarm for overall system health
    const systemHealthAlarm = new cloudwatch.CompositeAlarm(this, 'SystemHealthAlarm', {
      alarmDescription: 'Overall system health check - triggers when multiple issues detected',
      alarmRule: cloudwatch.AlarmRule.anyOf(
        cloudwatch.AlarmRule.allOf(
          cloudwatch.AlarmRule.fromAlarm(criticalFailureRateAlarm, cloudwatch.AlarmState.ALARM),
          cloudwatch.AlarmRule.fromAlarm(staleRecordsAlarm, cloudwatch.AlarmState.ALARM)
        ),
        cloudwatch.AlarmRule.allOf(
          cloudwatch.AlarmRule.fromAlarm(recoveryFailureAlarm, cloudwatch.AlarmState.ALARM),
          cloudwatch.AlarmRule.fromAlarm(dataIntegrityAlarm, cloudwatch.AlarmState.ALARM)
        )
      )
    });

    systemHealthAlarm.addAlarmAction(
      new cloudwatchActions.SnsAction(this.alarmTopic)
    );
  }

  private createDashboard(lambdaFunctions: { [key: string]: lambda.Function }, environment: string): cloudwatch.Dashboard {
    const dashboard = new cloudwatch.Dashboard(this, 'MonitoringDashboard', {
      dashboardName: `irp-${environment}-monitoring`,
      defaultInterval: cdk.Duration.hours(1)
    });

    const namespace = 'IntelligentReceiptProcessing';

    // Lambda functions overview
    const lambdaWidgets = Object.entries(lambdaFunctions).map(([name, func]) => [
      new cloudwatch.GraphWidget({
        title: `${name} - Invocations & Errors`,
        left: [func.metricInvocations()],
        right: [func.metricErrors()],
        width: 12,
        height: 6
      }),
      new cloudwatch.GraphWidget({
        title: `${name} - Duration & Throttles`,
        left: [func.metricDuration()],
        right: [func.metricThrottles()],
        width: 12,
        height: 6
      })
    ]).flat();

    // Step Functions widgets
    const stepFunctionsWidgets = [
      new cloudwatch.GraphWidget({
        title: 'Step Functions - Receipt Processing',
        left: [
          new cloudwatch.Metric({
            namespace: 'AWS/States',
            metricName: 'ExecutionsStarted',
            dimensionsMap: { StateMachineArn: `arn:aws:states:${this.region}:${this.account}:stateMachine:irp-${environment}-receipt-processing-workflow` },
            statistic: 'Sum'
          }),
          new cloudwatch.Metric({
            namespace: 'AWS/States',
            metricName: 'ExecutionsSucceeded',
            dimensionsMap: { StateMachineArn: `arn:aws:states:${this.region}:${this.account}:stateMachine:irp-${environment}-receipt-processing-workflow` },
            statistic: 'Sum'
          }),
          new cloudwatch.Metric({
            namespace: 'AWS/States',
            metricName: 'ExecutionsFailed',
            dimensionsMap: { StateMachineArn: `arn:aws:states:${this.region}:${this.account}:stateMachine:irp-${environment}-receipt-processing-workflow` },
            statistic: 'Sum'
          })
        ],
        width: 12,
        height: 6
      }),
      new cloudwatch.GraphWidget({
        title: 'Step Functions - Execution Time',
        left: [
          new cloudwatch.Metric({
            namespace: 'AWS/States',
            metricName: 'ExecutionTime',
            dimensionsMap: { StateMachineArn: `arn:aws:states:${this.region}:${this.account}:stateMachine:irp-${environment}-receipt-processing-workflow` },
            statistic: 'Average'
          })
        ],
        width: 12,
        height: 6
      })
    ];

    // Business metrics widgets
    const businessWidgets = [
      new cloudwatch.GraphWidget({
        title: 'Receipt Processing',
        left: [
          new cloudwatch.Metric({
            namespace,
            metricName: 'ReceiptsProcessed',
            dimensionsMap: { Status: 'processed' },
            statistic: 'Sum'
          }),
          new cloudwatch.Metric({
            namespace,
            metricName: 'ReceiptsProcessed',
            dimensionsMap: { Status: 'failed' },
            statistic: 'Sum'
          })
        ],
        width: 12,
        height: 6
      }),
      new cloudwatch.GraphWidget({
        title: 'OCR Confidence',
        left: [
          new cloudwatch.Metric({
            namespace,
            metricName: 'OCRConfidence',
            statistic: 'Average'
          })
        ],
        width: 12,
        height: 6
      }),
      new cloudwatch.GraphWidget({
        title: 'Expense Management',
        left: [
          new cloudwatch.Metric({
            namespace,
            metricName: 'ExpensesCreated',
            statistic: 'Sum'
          }),
          new cloudwatch.Metric({
            namespace,
            metricName: 'ExpensesApproved',
            statistic: 'Sum'
          }),
          new cloudwatch.Metric({
            namespace,
            metricName: 'ExpensesRejected',
            statistic: 'Sum'
          })
        ],
        width: 12,
        height: 6
      }),
      new cloudwatch.GraphWidget({
        title: 'API Performance',
        left: [
          new cloudwatch.Metric({
            namespace,
            metricName: 'APIRequests',
            statistic: 'Sum'
          })
        ],
        right: [
          new cloudwatch.Metric({
            namespace,
            metricName: 'APIResponseTime',
            statistic: 'Average'
          })
        ],
        width: 12,
        height: 6
      })
    ];

    // Security widgets
    const securityWidgets = [
      new cloudwatch.GraphWidget({
        title: 'Security Events',
        left: [
          new cloudwatch.Metric({
            namespace,
            metricName: 'SecurityEvents',
            statistic: 'Sum'
          })
        ],
        width: 12,
        height: 6
      }),
      new cloudwatch.GraphWidget({
        title: 'Authentication',
        left: [
          new cloudwatch.Metric({
            namespace,
            metricName: 'AuthenticationAttempts',
            dimensionsMap: { Success: 'True' },
            statistic: 'Sum'
          }),
          new cloudwatch.Metric({
            namespace,
            metricName: 'AuthenticationAttempts',
            dimensionsMap: { Success: 'False' },
            statistic: 'Sum'
          })
        ],
        width: 12,
        height: 6
      })
    ];

    // Error recovery widgets
    const errorRecoveryWidgets = [
      new cloudwatch.GraphWidget({
        title: 'Error Recovery Operations',
        left: [
          new cloudwatch.Metric({
            namespace,
            metricName: 'ErrorRecoverySuccess',
            statistic: 'Sum'
          }),
          new cloudwatch.Metric({
            namespace,
            metricName: 'ErrorRecoveryFailure',
            statistic: 'Sum'
          })
        ],
        width: 12,
        height: 6
      }),
      new cloudwatch.GraphWidget({
        title: 'Receipt Processing Health',
        left: [
          new cloudwatch.Metric({
            namespace,
            metricName: 'ReceiptsProcessed',
            dimensionsMap: { Status: 'processed' },
            statistic: 'Sum'
          }),
          new cloudwatch.Metric({
            namespace,
            metricName: 'ReceiptsProcessed',
            dimensionsMap: { Status: 'failed' },
            statistic: 'Sum'
          }),
          new cloudwatch.Metric({
            namespace,
            metricName: 'ReceiptsProcessed',
            dimensionsMap: { Status: 'retrying' },
            statistic: 'Sum'
          })
        ],
        width: 12,
        height: 6
      })
    ];

    // Add all widgets to dashboard
    dashboard.addWidgets(...lambdaWidgets);
    dashboard.addWidgets(...stepFunctionsWidgets);
    dashboard.addWidgets(...businessWidgets);
    dashboard.addWidgets(...securityWidgets);
    dashboard.addWidgets(...errorRecoveryWidgets);

    return dashboard;
  }

  private getDurationThreshold(functionName: string, environment: string): number {
    const baseThresholds: { [key: string]: number } = {
      'receipt-processing': 30000, // 30 seconds
      'expense-management': 10000, // 10 seconds
      'user-management': 5000,     // 5 seconds


    };

    const threshold = baseThresholds[functionName] || 15000; // Default 15 seconds
    
    // Increase thresholds for development environment
    return environment === 'production' ? threshold : threshold * 1.5;
  }
}