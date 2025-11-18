// Reusable monitoring construct for Lambda functions
// Provides standardized monitoring, alerting, and logging for all functions

import * as cdk from 'aws-cdk-lib';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cloudwatchActions from 'aws-cdk-lib/aws-cloudwatch-actions';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { Construct } from 'constructs';

export interface MonitoringConstructProps {
  functionName: string;
  lambdaFunction: lambda.Function;
  environment: string;
  alarmTopic: sns.Topic;
  errorThreshold?: number;
  durationThreshold?: number;
  logRetention?: logs.RetentionDays;
}

export class MonitoringConstruct extends Construct {
  public readonly logGroup: logs.LogGroup;
  public readonly errorAlarm: cloudwatch.Alarm;
  public readonly durationAlarm: cloudwatch.Alarm;
  public readonly throttleAlarm: cloudwatch.Alarm;

  constructor(scope: Construct, id: string, props: MonitoringConstructProps) {
    super(scope, id);

    const {
      functionName,
      lambdaFunction,
      environment,
      alarmTopic,
      errorThreshold = environment === 'production' ? 5 : 10,
      durationThreshold = 30000,
      logRetention = environment === 'production' ? logs.RetentionDays.ONE_MONTH : logs.RetentionDays.ONE_WEEK
    } = props;

    // Create log group with appropriate retention
    this.logGroup = new logs.LogGroup(this, 'LogGroup', {
      logGroupName: `/aws/lambda/${lambdaFunction.functionName}`,
      retention: logRetention,
      removalPolicy: environment === 'production' ? cdk.RemovalPolicy.RETAIN : cdk.RemovalPolicy.DESTROY
    });

    // Error rate alarm
    this.errorAlarm = new cloudwatch.Alarm(this, 'ErrorAlarm', {
      alarmName: `irp-${environment}-${functionName}-errors`,
      alarmDescription: `High error rate for ${functionName} function`,
      metric: lambdaFunction.metricErrors({
        period: cdk.Duration.minutes(5),
        statistic: 'Sum'
      }),
      threshold: errorThreshold,
      evaluationPeriods: 2,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    this.errorAlarm.addAlarmAction(new cloudwatchActions.SnsAction(alarmTopic));

    // Duration alarm
    this.durationAlarm = new cloudwatch.Alarm(this, 'DurationAlarm', {
      alarmName: `irp-${environment}-${functionName}-duration`,
      alarmDescription: `High duration for ${functionName} function`,
      metric: lambdaFunction.metricDuration({
        period: cdk.Duration.minutes(5),
        statistic: 'Average'
      }),
      threshold: durationThreshold,
      evaluationPeriods: 3,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    this.durationAlarm.addAlarmAction(new cloudwatchActions.SnsAction(alarmTopic));

    // Throttle alarm
    this.throttleAlarm = new cloudwatch.Alarm(this, 'ThrottleAlarm', {
      alarmName: `irp-${environment}-${functionName}-throttles`,
      alarmDescription: `Throttling detected for ${functionName} function`,
      metric: lambdaFunction.metricThrottles({
        period: cdk.Duration.minutes(5),
        statistic: 'Sum'
      }),
      threshold: 1,
      evaluationPeriods: 1,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING
    });

    this.throttleAlarm.addAlarmAction(new cloudwatchActions.SnsAction(alarmTopic));

    // Add environment variables for monitoring
    lambdaFunction.addEnvironment('LOG_GROUP_NAME', this.logGroup.logGroupName);
    lambdaFunction.addEnvironment('ENVIRONMENT', environment);

    // Grant CloudWatch permissions
    this.logGroup.grantWrite(lambdaFunction);
  }

  // Create custom metric filters for business events
  createBusinessMetricFilters() {
    // Receipt processing metrics
    new logs.MetricFilter(this, 'ReceiptProcessedFilter', {
      logGroup: this.logGroup,
      metricNamespace: 'IntelligentReceiptProcessing',
      metricName: 'ReceiptsProcessed',
      filterPattern: logs.FilterPattern.literal('[timestamp, level="INFO", message="Receipt processing request completed", ...]'),
      metricValue: '1',
      defaultValue: 0
    });

    // Error metrics
    new logs.MetricFilter(this, 'ErrorFilter', {
      logGroup: this.logGroup,
      metricNamespace: 'IntelligentReceiptProcessing',
      metricName: 'ApplicationErrors',
      filterPattern: logs.FilterPattern.literal('[timestamp, level="ERROR", ...]'),
      metricValue: '1',
      defaultValue: 0
    });

    // Security event metrics
    new logs.MetricFilter(this, 'SecurityEventFilter', {
      logGroup: this.logGroup,
      metricNamespace: 'IntelligentReceiptProcessing',
      metricName: 'SecurityEvents',
      filterPattern: logs.FilterPattern.literal('[timestamp, level="WARN", message="Security event", ...]'),
      metricValue: '1',
      defaultValue: 0
    });
  }

  // Create performance dashboard widgets
  createDashboardWidgets(): cloudwatch.IWidget[] {
    return [
      new cloudwatch.GraphWidget({
        title: `${this.node.id} - Invocations & Errors`,
        left: [
          new cloudwatch.Metric({
            namespace: 'AWS/Lambda',
            metricName: 'Invocations',
            dimensionsMap: {
              FunctionName: this.node.id
            },
            statistic: 'Sum'
          })
        ],
        right: [
          new cloudwatch.Metric({
            namespace: 'AWS/Lambda',
            metricName: 'Errors',
            dimensionsMap: {
              FunctionName: this.node.id
            },
            statistic: 'Sum'
          })
        ],
        width: 12,
        height: 6
      }),
      new cloudwatch.GraphWidget({
        title: `${this.node.id} - Duration & Memory`,
        left: [
          new cloudwatch.Metric({
            namespace: 'AWS/Lambda',
            metricName: 'Duration',
            dimensionsMap: {
              FunctionName: this.node.id
            },
            statistic: 'Average'
          })
        ],
        right: [
          new cloudwatch.Metric({
            namespace: 'AWS/Lambda',
            metricName: 'MemoryUtilization',
            dimensionsMap: {
              FunctionName: this.node.id
            },
            statistic: 'Average'
          })
        ],
        width: 12,
        height: 6
      })
    ];
  }
}